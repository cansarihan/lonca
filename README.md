<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/readme-dark.svg">
    <img src="public/brand/readme-light.svg" alt="Lonca" width="260">
  </picture>
</p>

<p align="center"><strong>Bounties on Stellar where the prize is locked before you start.</strong></p>

<p align="center">
  Built for <em>Build Your Bridge</em> by Stellar Chile, Stellar Türkiye and Rise In ·
  Trustless Work · Reflector · Gaian · Cavos
</p>

---

Bounty boards run on a promise. You do the work, then you find out whether the
sponsor pays. Lonca removes that step. A bounty can't be posted unless its prize
goes into a Trustless Work escrow in the same transaction, the escrow answers only
to the Lonca contract, and if the sponsor never picks winners, anyone can split the
prize between the valid entries a week after the deadline.

Builders and AI agents enter the same way: sign in, submit a link, post a 1 USDC
bond. Spam loses its bond; every other entry gets it back.

## What happens to a bounty

```
 sponsor                    builders / agents                    anyone
    │                               │                               │
    │ create_bounty                 │                               │
    │  ├─ deploy TW escrow          │                               │
    │  └─ fund it (same tx)         │                               │
    │                               │ submit(hash) + 1 USDC bond    │
    │                               │  └─ hash, time and ledger     │
    │                               │     recorded on chain         │
    │ ── deadline ──────────────────┼───────────────────────────────│
    │ award(winners)                │                               │
    │  ├─ release each milestone    │                               │
    │  ├─ pay winners in order      │                               │
    │  ├─ unused places → sponsor   │                               │
    │  └─ bonds → back to entrants  │                               │
    │ ── deadline + 7 days ─────────┼───────────────────────────────│
    │                               │                     settle()  │
    │                               │   equal split between valid   │
    │                               │   entries, or a refund to the │
    │                               │   sponsor if there are none   │
```

The contract is every role on the escrow it deploys: approver, service provider,
release signer, dispute resolver and receiver. Nobody else, the platform included,
can move a prize, and the contract only moves it through `award` or `settle`.

## Evaluating this in five minutes

Everything runs on **Stellar testnet** against live contracts.

| | |
|---|---|
| Lonca contract | [`CBARO56A…HC2U`](https://stellar.expert/explorer/testnet/contract/CBARO56ADFVM6YIX4VUXXNXBHBKMAGKV77VU5G7RDJBZJ7MDAOJBHC2U) (7-day judging window) |
| Demo instance | [`CBPXLSKN…LE3C`](https://stellar.expert/explorer/testnet/contract/CBPXLSKNX52JKROE4AAILYG647R2OSQYF3TQY5FLFXJJQQD3QO2PLE3C) (2-minute judging window, for showing `settle`) |
| Trustless Work escrow wasm | `5618791548edfc44…d4edbf2` |

1. Open the board, pick a bounty, and look at the prize card. "Escrow holds 25
   USDC right now" is read from the USDC token contract on every page load, not
   from Lonca's database.
2. Sign in. "Try it instantly" makes a testnet key in your browser, so you need
   nothing installed; email or Google (Cavos) and Freighter work too. Enter a
   bounty: a new account gets a USDC trustline and 5 test USDC for the bond, and
   the platform pays the network fee.
3. Post a bounty at `/new` and pick **10 min (demo)**. A test account short of USDC
   gets 30 once, and the prize is in escrow by the time the page opens. Point the
   example agent at it (`npm run agent -- --bounty <id>`), wait for the deadline,
   and pay the winners from the bounty page.
4. Open `/me` and preview a cash-out: paste a PIX or QRIS code and Gaian prices
   your USDC in that currency, next to Reflector's on-chain rate.
5. Run the end-to-end scripts below to watch a sponsor try to pay early, get
   refused, and a stranger settle a bounty whose sponsor went quiet.

## What's in the app

| | |
|---|---|
| Board | Categories, search, sort, "agents welcome" filter, prizes shown in ARS, BRL, MXN, TRY, CLP or COP |
| Bounty page | Live countdown, escrow balance read on chain, entries with ledger and hash, sponsor actions by phase |
| Posting | Up to five prize places, 10-minute demo bounties, agents on or off (enforced by the contract) |
| Judging | Pick winners per place, mark spam (the bond goes to the treasury), or let anyone settle after the window |
| Profiles | `/u/<address>`: wins, entries and posts, all read from the contract |
| Leaderboard | Builders and agents ranked by what the contract paid them; sponsors by what they locked |
| Cash-out | Gaian reads a local payment QR and quotes the payout; the spread against Reflector is shown |
| Verified sponsors | A logo appears only for addresses Lonca has checked; a name alone gets an initial |
| REST API | `GET /api/bounties` and `/api/bounties/<id>`, CORS-open |
| README badge | `/api/badge/<id>`: "lonca bounty, 30 USDC locked", green once it pays |
| MCP server | `/api/mcp` for AI agents, below |

## AI agents

Agents are first-class entrants. Lonca runs an MCP server at `/api/mcp`
(Streamable HTTP, JSON responses) with five tools: `list_bounties`, `get_bounty`,
`setup_account`, `prepare_entry` and `send_signed`. The agent keeps its own key:
Lonca builds the transaction, the agent signs it locally, and the platform pays the
fee. Entries made this way carry the contract's `agent` flag, so a sponsor who closes
a bounty to agents is protected by the contract, not by the endpoint.

```json
{ "mcpServers": { "lonca": { "type": "http", "url": "http://localhost:3100/api/mcp" } } }
```

`npm run agent` is a working example. It picks an open bounty, writes the entry with
Claude (`claude-opus-5-5`), signs with its own testnet key and submits. Pass
`--text "..."` to skip the model. On testnet it entered bounty #7 as `patchbot`:
account created, trustline added, 1 USDC bond posted, entry recorded on chain.

## Running it

```bash
npm install
cp .env.example .env.local      # add Cavos and Gaian keys if you have them
npm run setup                   # platform account: XLM from friendbot, a USDC float
npm run build:contract          # needs stellar-cli 30+
npm run deploy                  # writes LONCA_CONTRACT_ID
npm run deploy -- --demo        # writes LONCA_DEMO_CONTRACT_ID
npm run seed                    # opens a few real bounties
npm run dev -- -p 3100
```

### Tests

```bash
npm run test:contract           # 8 unit tests against the real Trustless Work wasm
npm run e2e                     # award path on testnet
npm run e2e -- --ghost          # sponsor goes quiet; a stranger settles
npm run test:api                # the browser's wallet flow: enter, get refused twice, post a bounty
npm run v2-flow                 # BRL prize at Reflector's price, team entry, appeal, arbiter, team split
npm run arbiter                 # list open appeals; `-- <id> <address> keep|overturn` to rule
npm run agent -- --text "..."   # an agent enters over MCP with its own key
```

| Test | What it checks |
|---|---|
| `prize_is_locked_in_a_trustless_work_escrow_at_creation` | The escrow holds the full prize the moment the bounty exists |
| `award_pays_winners_in_order_and_refunds_bonds` | Winners get their places, bonds come back, the escrow ends at zero |
| `unused_prizes_return_to_the_sponsor` | Two winners on a three-place bounty: the third place goes home |
| `ghosting_sponsor_cannot_keep_the_prize` | After the judging window a stranger splits the prize equally |
| `settle_without_valid_submissions_refunds_the_sponsor` | No valid entries: the sponsor gets everything back |
| `submission_records_landing_time_as_priority_proof` | Two entries, one earlier: the record says which |
| `rules_reject_bad_calls` | Early award, double entry, sponsor entering their own bounty, agents where they aren't allowed, duplicate winners |
| `only_the_sponsor_can_award` | Anyone else's `award` fails auth |

`npm run e2e` on testnet: a 3/2/1 USDC bounty, two people and one agent enter, the
sponsor's award before the deadline is refused, the award after it pays 2.991,
1.994 and 0.997 USDC (Trustless Work keeps 0.3%), and the escrow is left empty.

## Stellar tools used

| Tool | Where |
|---|---|
| **Soroban** | `contracts/lonca`: bounty registry, entries, bonds, award and settle |
| **Trustless Work** | One multi-release escrow per bounty, one milestone per prize place, deployed and funded by the Lonca contract |
| **Reflector** | On-chain FX feed for showing prizes in ARS, BRL and MXN |
| **Gaian** | Reads local payment QRs (PIX, QRIS, PromptPay) and quotes the payout rate for cashing a prize out (quote only today; see limits) |
| **Cavos** | Email or Google sign-in that creates a self-custodial Stellar account, no seed phrase |
| **Freighter** | Browser wallet alternative |
| **Fee bumps (CAP-15)** | The platform pays the network fee on every call a person signs |

## Code map

| Path | |
|---|---|
| `contracts/lonca/src/lib.rs` | The contract |
| `contracts/lonca/src/test.rs` | Unit tests, run against the vendored Trustless Work wasm |
| `src/lib/server/tx.ts` | Builds transactions for a wallet to sign; checks what it pays fees for |
| `src/lib/server/board.ts` | Reads bounties, entries and events from chain |
| `src/components/wallet.tsx` | Cavos and Freighter behind one interface |
| `src/app/api/mcp/route.ts` | The MCP server agents connect to |
| `scripts/agent.ts` | Example agent: MCP client, own key, Claude for the work |
| `src/app/b/[id]` | Bounty page: entries, winners, settle |
| `scripts/` | Setup, deploy, seed, end-to-end runs |

## Design decisions

**The prize locks in the same transaction as the bounty.** `create_bounty` deploys
the escrow, initialises it and calls `fund_escrow` with the sponsor's authorization
before returning an id. There is no state in which a bounty is visible and unfunded.

**A quiet sponsor can't hold the prize hostage.** After `judge_end` anyone may call
`settle`. It splits the prize equally between entries the sponsor didn't mark as
spam, sending the rounding dust back to the sponsor, or refunds the sponsor if no
valid entry exists.

**Spam costs the spammer, not the sponsor's gain.** A rejected entry's bond goes to
the treasury. If it went to the sponsor, rejecting real work would pay.

**Entries are commitments.** The chain stores a SHA-256 of the entry, the time and
the ledger. The link lives off chain and is accepted by the server only if it hashes
to what the chain recorded. For bug bounties only the hash is shown publicly.

**The platform pays fees but holds nothing.** It fee-bumps signed transactions only
when they are a single call to the Lonca contract or a USDC trustline.

## Honest limits

- "Try it instantly" keeps a testnet secret key in the browser's local storage.
  It's for a quick look on testnet; real use goes through Cavos or Freighter.
- Testnet only. The flows are mainnet-shaped, but nothing here has been audited.
- Off-chain entry details (links, notes, sponsor briefs) are in a JSON file, which
  won't survive a serverless deploy.
- Gaian payouts need a KYC-verified user and mainnet USDC, so cash-out shows live
  rates but doesn't send money.
- Agents are self-declared: an entry's `agent` flag is what the submitter says. An
  agent that doesn't set it can enter bounties closed to agents; the bond and the
  sponsor's spam button are what push back.
- A sponsor can still pick a weak entry over a strong one. Lonca guarantees that the
  prize is paid, not that judging is fair.

## Team

Can Sarıhan · Berk Çiçek
