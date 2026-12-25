const { ethers } = require('ethers');
const RPC = process.argv[2] || 'https://testnet-rpc.rayls.com';
const MINE = (process.env.MINE || '0xb1a36312d5e4e1e0ba1def3376c2640f7524cee6').toLowerCase();
const VAULT = '0x9c5ad5e5ea5b5910e7fd1e1cc7b70ce0e4bf06c2';
const RLS = '0x07e17e17e17e17e17e17e17e17e17e17e17e17ea';
const SHIELD_BLOCK = 28135250;
const CHAIN_ID = 7295799n;
const iface = new ethers.Interface([
  'function balanceOf(address) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)'
]);
async function main() {
  console.log('Step 1: connecting to ' + RPC);
  const p = new ethers.JsonRpcProvider(RPC);
  const net = await p.getNetwork();
  console.log('  chain id: ' + net.chainId.toString() + (net.chainId === CHAIN_ID ? ' (matches)' : ' (does NOT match, stopping)'));
  if (net.chainId !== CHAIN_ID) return;
  console.log('Step 2: choosing the block first');
  const num = (await p.getBlockNumber()) - 5;
  const blk = await p.getBlock(num);
  console.log('PINNED block ' + num + ' at ' + new Date(blk.timestamp * 1000).toISOString());
  async function tokenCall(fn, args, tag) {
    try {
      const raw = await p.call({ to: RLS, data: iface.encodeFunctionData(fn, args || []) }, tag);
      return iface.decodeFunctionResult(fn, raw)[0];
    } catch (e) { return null; }
  }
  const sym = await tokenCall('symbol', [], ethers.toQuantity(num));
  const dec = await tokenCall('decimals', [], ethers.toQuantity(num));
  console.log('Step 3: token at the RLS address: symbol ' + (sym === null ? 'n/a' : sym) + ', decimals ' + (dec === null ? 'n/a (assuming 18)' : dec.toString()));
  const d = dec === null ? 18 : Number(dec);
  function f(v) { return v === null ? 'n/a (state not available)' : ethers.formatUnits(v, d); }
  const tags = [['just before shield', SHIELD_BLOCK - 1], ['at shield block', SHIELD_BLOCK], ['pinned now', num]];
  const store = {};
  console.log('Step 4: public balances (my address ' + MINE + ', vault ' + VAULT + ')');
  for (let i = 0; i < tags.length; i++) {
    const label = tags[i][0];
    const t = ethers.toQuantity(tags[i][1]);
    const mineTok = await tokenCall('balanceOf', [ethers.getAddress(MINE)], t);
    const vaultTok = await tokenCall('balanceOf', [ethers.getAddress(VAULT)], t);
    let mineNat = null; let vaultNat = null;
    try { mineNat = await p.getBalance(ethers.getAddress(MINE), t); } catch (e) {}
    try { vaultNat = await p.getBalance(ethers.getAddress(VAULT), t); } catch (e) {}
    store[label] = { mineTok: mineTok, vaultTok: vaultTok };
    console.log('  ' + label + ' (block ' + tags[i][1] + ')');
    console.log('    my balanceOf: ' + f(mineTok) + ' | my native: ' + f(mineNat));
    console.log('    vault balanceOf: ' + f(vaultTok) + ' | vault native: ' + f(vaultNat));
  }
  const b = store['just before shield'];
  const a = store['at shield block'];
  console.log('Step 5: change across the shield block (it also includes any other transaction in that block)');
  if (b.mineTok !== null && a.mineTok !== null) console.log('  my balanceOf change: ' + f(a.mineTok - b.mineTok));
  if (b.vaultTok !== null && a.vaultTok !== null) console.log('  vault balanceOf change: ' + f(a.vaultTok - b.vaultTok));
  console.log('Done. All calls were eth_call or balance reads.');
}
main().catch(function (e) { console.log('ERROR ' + e.message); });
