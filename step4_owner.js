const { ethers } = require('ethers');
const RPC = process.argv[2] || 'https://testnet-rpc.rayls.com';
const OWNER = '0xbf099175a241194c38e977735d59ccb22596d775';
async function main() {
  console.log('Step 1: connecting to ' + RPC);
  const p = new ethers.JsonRpcProvider(RPC);
  const net = await p.getNetwork();
  console.log('  chain id: ' + net.chainId.toString() + (net.chainId === 7295799n ? ' (matches)' : ' (does NOT match, stopping)'));
  if (net.chainId !== 7295799n) return;
  console.log('Step 2: choosing the block first');
  const num = (await p.getBlockNumber()) - 5;
  const blk = await p.getBlock(num);
  const tag = ethers.toQuantity(num);
  console.log('PINNED block ' + num + ' at ' + new Date(blk.timestamp * 1000).toISOString());
  const code = await p.getCode(OWNER, tag);
  console.log('Step 3: owner contract ' + OWNER + ' | code bytes ' + ((code.length - 2) / 2));
  const iface = new ethers.Interface([
    'function getThreshold() view returns (uint256)',
    'function getOwners() view returns (address[])',
    'function getMinDelay() view returns (uint256)',
    'function owner() view returns (address)'
  ]);
  async function tryFn(fn) {
    try {
      const raw = await p.call({ to: OWNER, data: iface.encodeFunctionData(fn, []) }, tag);
      return iface.decodeFunctionResult(fn, raw)[0];
    } catch (e) { return null; }
  }
  const thr = await tryFn('getThreshold');
  const own = await tryFn('getOwners');
  const delay = await tryFn('getMinDelay');
  const ow = await tryFn('owner');
  console.log('  getThreshold(): ' + (thr === null ? 'not present' : thr.toString()));
  console.log('  getOwners() count: ' + (own === null ? 'not present' : own.length));
  console.log('  getMinDelay(): ' + (delay === null ? 'not present' : delay.toString()));
  console.log('  owner(): ' + (ow === null ? 'not present' : ow));
  console.log('Done. Signer addresses are not printed.');
}
main().catch(function (e) { console.log('ERROR ' + e.message); });
