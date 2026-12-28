const { ethers } = require('ethers');
const RPC = 'https://testnet-rpc.rayls.com';
const HASH = '0xaad7791e49c8871d764d12b4db8a94d5601168621145e66d5790ce29899feec9';
const A = '0xb1a36312d5e4E1E0bA1DeF3376C2640f7524CeE6';
const A_NAME = 'freeboy-a';
const B_NAME = 'freeboy-dev';
const B = process.argv[2] || null;
if (B && !ethers.isAddress(B)) { console.error("That is not a valid address: " + B); process.exit(1); }
const AMOUNT = ethers.parseUnits('0.5', 18);
const iface = new ethers.Interface([
  'event PriceUsed(address indexed signer, uint256 rate, uint256 signedRate, uint256 timestamp)',
  'event Nullifier(uint256 indexed vaultId, uint256 indexed treeNumber, uint256 indexed nullifier)',
  'event Commitment(uint256 indexed vaultId, uint256 indexed commitment)',
  'event EncryptedNote(uint256 indexed vaultId, uint256 indexed commitment, bytes ciphertextI, bytes ciphertextII)',
  'event FeePaidOut(uint256 indexed vaultId, address indexed token, address indexed to, uint256 amount)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event FeeSettled(bytes32 indexed action, address indexed token, uint256 amount, uint256 relayerPart, uint256 treasuryPart)'
]);
const f = (v) => ethers.formatUnits(v, 18);
(async () => {
  const p = new ethers.JsonRpcProvider(RPC);
  console.log('step 1/6 reading the transaction and receipt by hash');
  const tx = await p.getTransaction(HASH);
  const rc = await p.getTransactionReceipt(HASH);
  const blk = await p.getBlock(rc.blockNumber);
  console.log('  my send: ' + A_NAME + ' (' + A + ') to ' + B_NAME + ', amount 0.5 USDr, shielded, in the Enygma Public testnet app');
  console.log('  hash:', HASH);
  console.log('  block:', rc.blockNumber, '| time (UTC):', new Date(blk.timestamp * 1000).toISOString());
  console.log('  status:', rc.status === 1 ? 'ok' : 'failed');
  console.log('  sent by:', tx.from, '(the Enygma relayer)');
  console.log('  to:', tx.to);
  console.log('  selector:', tx.data.slice(0, 10), '| input bytes:', (tx.data.length - 2) / 2, '| gas used:', rc.gasUsed.toString());
  console.log('step 2/6 counting the public events');
  const counts = {};
  for (const l of rc.logs) {
    let name = 'unknown';
    try { name = iface.parseLog(l).name; } catch (e) {}
    counts[name] = (counts[name] || 0) + 1;
  }
  for (const k of Object.keys(counts)) console.log('  ' + k + ': ' + counts[k]);
  console.log('step 3/6 reading the fee token');
  let sym = 'unknown';
  let tokenAddr = null;
  for (const l of rc.logs) {
    let d = null;
    try { d = iface.parseLog(l); } catch (e) {}
    if (d && d.name === 'FeePaidOut') tokenAddr = d.args.token;
  }
  if (tokenAddr) {
    try {
      const c = new ethers.Contract(tokenAddr, ['function symbol() view returns (string)'], p);
      sym = await c.symbol();
    } catch (e) {}
  }
  console.log('  fee token:', tokenAddr, '| symbol:', sym);
  console.log('step 4/6 decoding the fee and token events (amounts in ' + sym + ')');
  for (const l of rc.logs) {
    let d = null;
    try { d = iface.parseLog(l); } catch (e) {}
    if (!d) continue;
    if (d.name === 'FeePaidOut') console.log('  FeePaidOut: to', d.args.to, 'amount', f(d.args.amount));
    if (d.name === 'FeeSettled') console.log('  FeeSettled: amount', f(d.args.amount), '| relayerPart', f(d.args.relayerPart), '| treasuryPart', f(d.args.treasuryPart));
    if (d.name === 'Transfer') console.log('  Transfer: from', d.args.from, 'to', d.args.to, 'value', f(d.args.value));
  }
  console.log('step 5/6 searching all public data for what I know');
  const blob = (tx.data + rc.logs.map((l) => l.data + l.topics.join('')).join('')).toLowerCase().replace(/0x/g, '');
  const has = (s) => (blob.includes(s.toLowerCase().replace(/^0x/, '')) ? 'FOUND' : 'not found');
  console.log('  sender ' + A_NAME + ' address:', has(A));
  console.log('  receiver ' + B_NAME + ' address:', B ? has(B) : 'skipped, no address given');
  console.log('  amount 0.5 as a 32-byte value:', has(AMOUNT.toString(16).padStart(64, '0')));
  console.log('step 6/6 done');
  console.log('  explorer: https://testnet-explorer.rayls.com/tx/' + HASH);
})().catch((e) => { console.error('failed:', e.message); process.exit(1); });
