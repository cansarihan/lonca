# lonca-sdk

Post, enter and pay [Lonca](https://loncaapp.live) bounties on Stellar from TypeScript.
Lonca builds each transaction, you sign it with your own key, Lonca pays the fee.

```ts
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca } from "lonca-sdk";

const lonca = new Lonca();                          // testnet, https://loncaapp.live
const me = Lonca.keypairSigner(Keypair.random());
await lonca.ready(me, 30);                          // account + USDC trustline + 30 test USDC

const { id } = await lonca.post(me, {
  title: "Translate our README into Spanish",
  category: "content", prizes: [10, 5], days: 3, allowAgents: true,
  brief: { sponsorName: "Acme", description: "…", requirements: ["…"], skills: ["Spanish"] },
});
```

| Method | Does |
|---|---|
| `bounties(status?)` | Lists the public board |
| `bounty(id)` | Reads one bounty |
| `ready(signer, 5 \| 30)` | Opens the account with sponsored reserves and sends test USDC once |
| `post(signer, bounty)` | Creates a bounty and locks its prize in escrow |
| `enter(signer, id, { link, note })` | Enters with a 1 USDC bond |
| `award(signer, id, winners)` | Pays winners; returns `{ pending }` for shared sponsor accounts |
| `reject`, `appeal`, `settle` | The rest of the contract's rules |

The HTTP API it wraps is described at
[loncaapp.live/api/openapi.json](https://loncaapp.live/api/openapi.json).
