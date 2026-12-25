const { ethers } = require('ethers');
const RPC = process.argv[2] || 'https://testnet-rpc.rayls.com';
const EXPL = 'https://testnet-explorer.rayls.com/api/v2';
const CHAIN_ID = 7295799n;
const REGISTER_TX = '0xc3c6336636a3b2de715d05cef4a1ba9a615f70d61b9b29e882024c778aee8f52';
const RELAYER = '0xa5f0c684eb49866a9f62f901cd85f98a19da0ac8';
const CONTRACTS = [
  ['EnygmaRelay', '0x57029f958917c80db8cce0ab02d380fe9778b6c3'],
  ['UserRegistry', '0xa473291ffb33e2276f364fae169f03c4406719e9'],
  ['SharedVault', '0x9c5ad5e5ea5b5910e7fd1e1cc7b70ce0e4bf06c2'],
  ['RlsGasForwarder', '0xeb3aa5e1e20e29c73148909d8582a41a32d68046'],
  ['PublicSender', '0x2f91e71ea5636e96f7b78807beb3135a82eb690c']
];
const ROLE = /owner|admin|auditor|relayer|paused|treasury|operator|governor/i;
function plain(x) {
  if (typeof x === 'bigint') return x.toString();
  if (Array.isArray(x)) return x.map(plain);
  return x;
}
function fmt(res) { return JSON.stringify(plain(res)).slice(0, 110); }
async function get(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
async function loadAbi(addr) {
  const d = await get(EXPL + '/smart-contracts/' + addr);
  let items = [];
  if (d && Array.isArray(d.abi)) items = items.concat(d.abi);
  if (d && d.implementations) {
    for (let i = 0; i < d.implementations.length; i++) {
      const a = d.implementations[i].address_hash || d.implementations[i].address;
      const di = await get(EXPL + '/smart-contracts/' + a);
      if (di && Array.isArray(di.abi)) items = items.concat(di.abi);
    }
  }
  return { name: d && d.name, items: items };
}
async function main() {
  console.log('Step 1: connecting to ' + RPC);
  const p = new ethers.JsonRpcProvider(RPC);
  let net;
  try { net = await p.getNetwork(); } catch (e) {
    console.log('Could not reach this RPC: ' + e.message.slice(0, 100));
    console.log('Copy the testnet RPC URL from your wallet network settings and run: node step2_enygma_views.js <that URL>');
    return;
  }
  console.log('  chain id: ' + net.chainId.toString() + (net.chainId === CHAIN_ID ? ' (matches the Enygma Public testnet)' : ' (does NOT match 7295799, stopping)'));
  if (net.chainId !== CHAIN_ID) return;
  console.log('Step 2: choosing the block first');
  const num = (await p.getBlockNumber()) - 5;
  const blk = await p.getBlock(num);
  const tag = ethers.toQuantity(num);
  console.log('PINNED block ' + num + ' at ' + new Date(blk.timestamp * 1000).toISOString());

  console.log('Step 3: finding my address from the register transaction');
  const exclude = new Set(CONTRACTS.map(function (c) { return c[1]; }).concat([RELAYER]));
  const cands = [];
  const tx = await get(EXPL + '/transactions/' + REGISTER_TX);
  if (tx && tx.from && tx.from.hash) cands.push(tx.from.hash.toLowerCase());
  const lg = await get(EXPL + '/transactions/' + REGISTER_TX + '/logs');
  if (lg && lg.items) {
    lg.items.forEach(function (l) {
      if (l.decoded && l.decoded.parameters) {
        l.decoded.parameters.forEach(function (q) {
          if (typeof q.value === 'string' && ethers.isAddress(q.value)) cands.push(q.value.toLowerCase());
        });
      }
    });
  }
  const uniq = Array.from(new Set(cands)).filter(function (a) { return !exclude.has(a); });
  console.log('  candidates: ' + (uniq.length ? uniq.join(', ') : 'none found'));
  if (!uniq.length) { console.log('No address found. Send me this output.'); return; }
  const regI = new ethers.Interface(['function isRegistered(address) view returns (bool)']);
  let pick = process.env.MINE ? process.env.MINE.toLowerCase() : null;
  for (let u = 0; u < uniq.length && !pick; u++) {
    try {
      const raw = await p.call({ to: CONTRACTS[1][1], data: regI.encodeFunctionData('isRegistered', [ethers.getAddress(uniq[u])]) }, tag);
      const ok = regI.decodeFunctionResult('isRegistered', raw)[0];
      console.log('  isRegistered(' + uniq[u] + '): ' + ok);
      if (ok) pick = uniq[u];
    } catch (e) { console.log('  isRegistered check failed for ' + uniq[u]); }
  }
  if (!pick) { console.log('None of the candidates is registered. Run again with MINE=<your address from the app>'); return; }
  const mine = ethers.getAddress(pick);
  const fresh = ethers.getAddress('0x' + ethers.id('two-banks-check-fresh-address-enygma').slice(26));
  console.log('  using as mine: ' + mine);
  console.log('  fresh address: ' + fresh);

  let sweeps = 0;
  for (let c = 0; c < CONTRACTS.length; c++) {
    const label = CONTRACTS[c][0];
    const addr = CONTRACTS[c][1];
    console.log('');
    console.log('Step ' + (4 + c) + ': ' + label + ' ' + addr);
    const abi = await loadAbi(addr);
    const fns = abi.items.filter(function (i) { return i.type === 'function' && (i.stateMutability === 'view' || i.stateMutability === 'pure'); });
    console.log('  explorer name: ' + abi.name + ' | view functions in ABI: ' + fns.length);
    console.log('  view names like balance, supply or total: ' + (fns.filter(function (f) { return /balance|supply|total/i.test(f.name); }).map(function (f) { return f.name + '(' + f.inputs.map(function (i) { return i.type; }).join(',') + ')'; }).join(', ') || 'none'));
    let shown = 0;
    for (let k = 0; k < fns.length && shown < 40; k++) {
      const f = fns[k];
      let iface;
      try { iface = new ethers.Interface([f]); } catch (e) { continue; }
      async function run(args) {
        try {
          const raw = await p.call({ to: addr, data: iface.encodeFunctionData(f.name, args) }, tag);
          return fmt(iface.decodeFunctionResult(f.name, raw));
        } catch (e) { return 'reverted'; }
      }
      if (f.inputs.length === 1 && f.inputs[0].type === 'address') {
        sweeps++; shown++;
        console.log('  ' + f.name + '(address): mine=' + (await run([mine])) + ' | fresh=' + (await run([fresh])));
      } else if (f.inputs.length === 0 && ROLE.test(f.name)) {
        shown++;
        const out = await run([]);
        let extra = '';
        const m = out.match(/0x[0-9a-fA-F]{40}/);
        if (m) { const code = await p.getCode(m[0], tag); extra = ' | ' + ((code.length - 2) / 2) + ' code bytes'; }
        console.log('  ' + f.name + '(): ' + out + extra);
      }
    }
  }
  console.log('');
  console.log('Done. Address-argument views called: ' + sweeps + '. All calls were eth_call at block ' + num + '.');
}
main().catch(function (e) { console.log('ERROR ' + e.message); });
