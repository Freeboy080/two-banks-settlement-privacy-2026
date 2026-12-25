const { ethers } = require('ethers');
const RPC = 'https://ethereum-rpc.publicnode.com';
const REGISTRY = '0xeb5015fF021DB115aCe010f23F55C2591059bBA0';
const CUSDC = '0xe978F22157048E5DB8E5d07971376e86671672B2';
const ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function underlying() view returns (address)',
  'function inferredTotalSupply() view returns (uint256)',
  'function confidentialTotalSupply() view returns (bytes32)',
  'function confidentialBalanceOf(address) view returns (bytes32)',
  'function isConfidentialTokenValid(address) view returns (bool)'
];
const iface = new ethers.Interface(ABI);
function mask(a) { return a.slice(0, 6) + '...' + a.slice(-4); }
function show(v) { return v === null ? 'not present or reverted' : v.toString(); }
async function main() {
  console.log('Step 1: connecting to ' + RPC);
  const p = new ethers.JsonRpcProvider(RPC);
  console.log('Step 2: choosing the finalized block first');
  const blk = await p.getBlock('finalized');
  const tag = ethers.toQuantity(blk.number);
  console.log('PINNED block ' + blk.number + ' at ' + new Date(blk.timestamp * 1000).toISOString());
  async function call(addr, fn, args) {
    try {
      const raw = await p.call({ to: addr, data: iface.encodeFunctionData(fn, args || []) }, tag);
      return iface.decodeFunctionResult(fn, raw)[0];
    } catch (e) { return null; }
  }
  console.log('Step 3: the confidential wrapper listed by Zama: ' + CUSDC);
  console.log('  name(): ' + show(await call(CUSDC, 'name')));
  console.log('  symbol(): ' + show(await call(CUSDC, 'symbol')));
  const dec = await call(CUSDC, 'decimals');
  console.log('  decimals(): ' + show(dec));
  console.log('Step 4: is it valid in the official registry ' + REGISTRY + '?');
  console.log('  isConfidentialTokenValid: ' + show(await call(REGISTRY, 'isConfidentialTokenValid', [CUSDC])));
  console.log('Step 5: the plain token underneath');
  const under = await call(CUSDC, 'underlying');
  console.log('  underlying(): ' + show(under));
  if (under) {
    console.log('  name(): ' + show(await call(under, 'name')));
    console.log('  symbol(): ' + show(await call(under, 'symbol')));
    const ud = await call(under, 'decimals');
    const pool = await call(under, 'balanceOf', [CUSDC]);
    console.log('  balanceOf(wrapper contract): ' + (pool === null ? 'n/a' : ethers.formatUnits(pool, ud) + ' (a plain number anyone can read)'));
  }
  console.log('Step 6: totals on the wrapper');
  const inf = await call(CUSDC, 'inferredTotalSupply');
  console.log('  inferredTotalSupply(): ' + (inf === null ? 'not present or reverted' : ethers.formatUnits(inf, dec || 6)));
  console.log('  confidentialTotalSupply(): ' + show(await call(CUSDC, 'confidentialTotalSupply')));
  console.log('Step 7: finding one recent holder in ConfidentialTransfer logs');
  const topic0 = ethers.id('ConfidentialTransfer(address,address,bytes32)');
  const spans = [2000, 10000, 40000];
  let holder = null;
  for (let i = 0; i < spans.length && !holder; i++) {
    try {
      const logs = await p.getLogs({ address: CUSDC, topics: [topic0], fromBlock: blk.number - spans[i], toBlock: blk.number });
      console.log('  last ' + spans[i] + ' blocks: ' + logs.length + ' logs');
      for (let j = logs.length - 1; j >= 0 && !holder; j--) {
        const to = ethers.getAddress('0x' + logs[j].topics[2].slice(26));
        if (to !== ethers.ZeroAddress) holder = to;
      }
    } catch (e) { console.log('  range ' + spans[i] + ' failed: ' + e.message.slice(0, 80)); }
  }
  if (holder) {
    console.log('  holder (masked): ' + mask(holder));
    console.log('  confidentialBalanceOf(holder): ' + show(await call(CUSDC, 'confidentialBalanceOf', [holder])));
    console.log('  that value is a 32-byte handle, not an amount');
  } else {
    console.log('  no holder found in the ranges tried');
  }
  console.log('Step 8: a fresh address');
  const fresh = ethers.getAddress('0x' + ethers.id('two-banks-check-fresh-address').slice(26));
  console.log('  fresh: ' + fresh);
  console.log('  confidentialBalanceOf(fresh): ' + show(await call(CUSDC, 'confidentialBalanceOf', [fresh])));
  if (under) console.log('  plain balanceOf(fresh): ' + show(await call(under, 'balanceOf', [fresh])));
  console.log('Done. All calls were eth_call or log reads at block ' + blk.number + '.');
}
main().catch(function (e) { console.log('ERROR ' + e.message); });
