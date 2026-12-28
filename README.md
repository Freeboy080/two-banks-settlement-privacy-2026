# How can two banks settle tokenized assets on-chain without revealing their balances to each other?

Short answer: each bank keeps its balances on its own chain, and the trade itself settles in one atomic transaction on a shared hub where amounts are hidden behind commitments. Rayls documents this design as Enygma DvP on a Private Network. I read the docs, compared them with four other approaches, and ran my own read-only checks. Everything is labelled as documented or tested.

![How a trade settles between two banks on Rayls](settle_diagram.png)

## Who sees what (my own synthesis of the Rayls docs, not an official table)

| Party | Sees | Does not see |
|---|---|---|
| The other bank | Its own balance. The swap terms, which are encrypted for the counterparty | The other bank's balances |
| Other network members | That activity happened | Amounts, and who receives each payment |
| Network operator | Every Enygma transfer and swap term, decrypted | Nothing hidden from it, but it holds view keys, not spend keys |
| Public outsiders on the Hub | Swap started, completed, cancelled or expired events (tagged with a shared id), NFT deposits and withdrawals, mints and burns | Enygma amounts |

![Who sees what in a Rayls bank-to-bank swap](who_sees_what.png)

Open point: the DvP page does not say whether the Hub hides the identities of the two parties. I do not claim it does.

Caveat from the docs: with two participants, each bank knows the other is its only possible counterparty. The docs recommend at least four participants.

## How it settles (documented)

- Each side's asset is locked in a vault on the Private Network Hub.
- One Hub transaction spends both coins and creates the new ones, so both legs settle or neither does.
- Swap validity defaults to two days. It must be more than 5 hours and less than 14 days.
- Available per the docs: Enygma tokens against ERC-721, and against fungible ERC-1155 IDs.
- Not available per the docs: non-fungible ERC-1155, auctions, brokers, payment in non-Enygma tokens, and DvP within a single Sovereign ledger.

I did not run a swap. This part is documented, not tested.

## Other approaches, same question

- Canton: atomic DvP in one transaction with sub-transaction privacy. Each party sees only its part. Trades that use the Global Synchronizer expose some transactions to Super Validators. Dedicated synchronizers keep full sub-transaction privacy. (Canton docs, undated; Canton blog, 14 Aug 2025)
- Zama ERC-7984: confidential token standard using encrypted balances (FHE). Draft ERC, created 2025-07-03. Wrap amounts and addresses are public, and decryption is done by a committee of KMS operators (L2BEAT).
- LF Decentralized Trust Paladin: Pente privacy groups, Zeto ZKP tokens and Noto notarized tokens. Bank of Korea joined the foundation as its 10th central bank member on 11 Nov 2025.
- Project Agora: a BIS and IIF prototype report published 27 May 2026. Context only, I did not test it.

## What I checked myself

| Claim | Proof file | Block | Status |
|---|---|---|---|
| Zama cUSDC wrapper is registered, pooled total is public, per-holder balances are handles | step1_output.txt | Ethereum 26,698,823 (2026-12-24 07:44:23 UTC) | Tested |
| Rayls Enygma contracts expose no balance, supply or total view. The auditor key is stored in UserRegistry | step2_output.txt | Rayls testnet 30,025,454 (2026-12-24 08:05:51 UTC) | Tested |
| The testnet vault holds RLS tokens publicly (123,605.27 RLS) | step3_output.txt | Rayls testnet 30,026,565 (2026-12-24 08:16:00 UTC) | Tested |
| The owner contract of the Enygma contracts has code, type not identified | step4_output.txt | Rayls testnet 30,026,774 (2026-12-24 08:17:55 UTC) | Tested, type unknown |
| My own shielded send shows no sender, receiver or amount in public data | step5_output.txt, step 5 | Rayls testnet 30,654,403 (2026-12-28 07:45:22 UTC) | Tested |

## My own shielded transfer (tested)

On 28 Dec 2026 I sent 0.5 USDr between two of my own accounts in the Enygma Public testnet app, from freeboy-a to freeboy-dev. I know the sender, the receiver and the amount, so I could check what the public transaction shows.

- Transaction: 0xaad7791e49c8871d764d12b4db8a94d5601168621145e66d5790ce29899feec9
- Rayls testnet block 30,654,403, 2026-12-28 07:45:22 UTC. Explorer: https://testnet-explorer.rayls.com/tx/0xaad7791e49c8871d764d12b4db8a94d5601168621145e66d5790ce29899feec9
- The transaction was sent by the Enygma relayer, not by my account.
- My sender address, the receiver address and the amount 0.5 do not appear in the transaction data or its events. Proof: step5_output.txt, step 5.
- What is public: 2 nullifiers, 3 commitments, 3 encrypted notes, and a fee of about 144.7 RLS (test tokens) split between the relayer and the treasury (step 4).
- This matches the docs: outsiders see that a shielded payment happened, not the sender, receiver or amount.

What this does not show: it is one transfer on a testnet with test tokens. "Not found" means there is no readable copy of those values in the public data. It does not prove the cryptography. On testnet Rayls is the auditor and can read. Registering, shielding and unshielding are public by design. I did not run a public control transfer. My reading of which note was the payment and which paid the fee is a guess.

## What this does not show

- Step 3 also tried a before and after comparison around a shield. It is invalid, because the token precompile ignores the block tag and returned identical values. I do not use it.
- I did not run a DvP swap and did not test Sovereign DvP.
- I could not identify the owner contract type, so I do not call it a multisig.
- The testnet RPC and explorer are run by Rayls, so they are not independent. The Ethereum reads use an independent public node.
- The operator reads everything. The privacy here is between banks and from outsiders, not from the operator.
- Docs pages are dated 22 Oct to 25 Nov 2026 and may change.

## Decision checklist for compliance teams (my questions, built from the docs above)

1. Can your institution accept that the network operator reads every transfer and swap term? The docs say it holds view keys, not spend keys.
2. Will the network have at least four participants? With two, each bank knows the other is its only counterparty.
3. Do you need the parties' identities hidden, not only the amounts? The docs do not say, so confirm with Rayls before relying on it.
4. Is your asset supported? Enygma tokens against ERC-721 and fungible ERC-1155 are available. Non-fungible ERC-1155, auctions and brokers are not.
5. Are the two banks on separate chains? DvP within a single Sovereign ledger is not supported.
6. Is a swap window of two days by default (more than 5 hours, less than 14 days) workable for your settlement cycle?
7. Do you need an auditor beyond the operator? DvP-specific auditors are listed as not available.

One line of general background, not a Rayls claim: on a plain permissioned chain where all members share one ledger, every member holds the same data unless a separate privacy layer is added, so balances are not hidden from each other by default.

## Quick check (10 seconds)

    npm install
    node step1_confidential_read.js

## Reproduce

Needs Node 18 or later. Run `npm install` once in this folder, then run each script:

    node step1_confidential_read.js
    node step2_enygma_views.js
    node step3_pool_and_shield.js
    node step4_owner.js
    node step5_my_shielded_send.js 0x66c07D54783bf8d38433A9FEEACFAD95807b5553

Free public nodes keep only about 128 recent blocks of state. Run the steps in one go, or use an archive RPC, or old blocks will fail.

## Sources

- Rayls Enygma private DvP: https://docs.rayls.com/docs/enygma-private-dvp?utm_source=github&utm_medium=community&utm_campaign=the_rail&utm_content=freeboy080
- How Enygma works: https://docs.rayls.com/docs/how-enygma-works?utm_source=github&utm_medium=community&utm_campaign=the_rail&utm_content=freeboy080
- Privacy in a Private Network: https://docs.rayls.com/docs/evm-privacy?utm_source=github&utm_medium=community&utm_campaign=the_rail&utm_content=freeboy080
- Enygma privacy and auditing: https://docs.rayls.com/docs/enygma-privacy-and-auditing?utm_source=github&utm_medium=community&utm_campaign=the_rail&utm_content=freeboy080
- Canton use cases: https://docs.canton.network/overview/understand/use-cases
- ERC-7984: https://zama.org/erc-7984

Disclosure: I am a Rayls ambassador and a contributor to The Rail program. I wrote this for The Rail Deep Answer quest, and links to Rayls pages carry tracking parameters for that reason.
