# STEAZYFLOW

A 1-of-1 streetwear storefront that takes payment on Solana. Static, dependency-free,
deployable anywhere that serves files.

```
index.html        Landing — hero, drop rail, categories, houses, gallery, codex
shop.html         The gallery — filter by category and by house, deep-linkable
product.html      The exhibit — ?id=…, drag-to-rotate turntable
legal.html        Shipping, returns, sizing, care, authenticity, IP, crypto terms, privacy
verify-order.js   ← run this before you ship anything
assets/
  catalog.js      ← THE ONLY FILE YOU EDIT: stock, brands, wallet, rails
  steazy.css      Design system
  steazy.js       Shared interactions
  store.js        Bag, scarcity, reservation timer, checkout
  solana.js       Solana Pay: URL building, chain watching, payment validation
  qr.js           QR encoder (so no QR library and no third-party QR image API)
```

No build step. No framework. **No `@solana/web3.js`** — the wallet builds and signs the
transaction, so all this needs is base58 and JSON-RPC. One external request in the whole
site: the Inter Tight variable font.

---

## Run it locally

```bash
cd steazyflow
python3 -m http.server 8000
# http://localhost:8000
```

Use `http://`, not `file://` — `product.html` reads its `?id=` query string.

---

## Taking payment

### 1. Point it at your wallet

In `assets/catalog.js`:

```js
solana: {
  recipient: "YourSolanaAddressHere",   // ← the only required change
  cluster:   "mainnet-beta",
  rpc:       "https://api.mainnet-beta.solana.com",
  rails:       ["usdc", "sol"],
  defaultRail: "usdc"
}
```

Until you change `recipient`, the store **refuses to generate a payment request at all**.
It still walks the whole checkout so you can test it, the button reads
*"Record order (no payment)"*, and the confirmation says plainly that no payment was taken.
It cannot silently take real money to an address you don't control.

### 2. Choose your rails

| | USDC | SOL |
|---|---|---|
| Price mapping | 1:1 with the listed price | live rate, locked at quote time |
| Needs a price oracle | no | yes (Jupiter, CoinGecko fallback) |
| Refund maths | trivial | token amount ≠ dollar value later |

**USDC is the default and it is the right default for apparel.** A $480 jacket costs 480
USDC. With SOL, you refund the *token amount* someone sent, so if SOL moves 20% between
purchase and return, somebody loses 20%. That is a real support burden, not a theoretical
one. Offer SOL because people want it, but expect USDC to carry the volume.

### 3. Replace the RPC endpoint

Do this before you take any real traffic. `api.mainnet-beta.solana.com` returns HTTP 429
under even light load — I hit it repeatedly just testing this build. When it throttles, the
checkout keeps polling and simply looks slow to the buyer. Helius, QuickNode and Triton all
have free tiers that fix it.

### 4. Test on devnet first

```js
cluster: "devnet",
rpc:     "https://api.devnet.solana.com",
rails:   ["sol"]        // devnet USDC is a different mint
```

Fund a wallet from a devnet faucet and run a real end-to-end purchase for a few cents.

---

## Before you ship — read this

**The checkout screen is not evidence of payment.**

Verification runs in the buyer's browser, which the buyer controls. Someone technical can
make the UI say "confirmed" without paying you. What they cannot forge is the chain.

So every order records a **reference** (a single-use pubkey) and a **transaction
signature**. Verify them yourself:

```bash
node verify-order.js \
  --ref    9d7kZpg3CM7bE1AKgcwpc4c4ZhPvyHhBnpCvLRxCPeDB \
  --to     YourWalletAddress \
  --amount 480 \
  --mint   EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v   # omit for SOL
```

```
VERIFIED  payment confirmed on chain — safe to ship      → exit 0
REJECTED  underpaid — do NOT ship                        → exit 1
```

It exits non-zero on failure, so you can gate a fulfilment script on it. It uses the same
validation code as the storefront, just run somewhere the buyer can't reach.

The values for an order are in the browser under:

```js
JSON.parse(localStorage.getItem('sf_orders')).at(-1).payment
```

Which points at the other thing you must fix ↓

---

## Still open before this is a real shop

Three of these are architectural, not cosmetic. I have not solved them, and no amount of
front-end work can.

1. **Orders live in the buyer's browser.** `localStorage` is not an order system. If they
   clear their browser, your record is gone. You need a datastore — even a Google Sheet via
   a webhook beats this.

2. **Two people can buy the same 1-of-1.** The sold-out lock is per-browser. Nothing stops
   two people paying for the same garment within the same minute, and because blockchain
   payments are irreversible, you will be refunding somebody manually. This is the most
   likely thing to actually bite you. Fixing it needs server-side stock with a real lock.

3. **Prices are client-side.** Anyone can edit `catalog.js` in their own browser and
   generate a payment request for $1. `verify-order.js` catches it — *if you run it every
   time* — because you pass the expected amount yourself. Do not skip that step.

4. **Legal review.** `legal.html` is written to match how the store behaves, and it covers
   the crypto-specific ground (irreversibility, no chargebacks, refund-in-kind, on-chain
   data being permanent and public). It is not legal advice. Accepting crypto raises
   money-transmission, VASP-registration and AML questions that vary a lot by
   jurisdiction — get advice for where you actually trade.

---

## Managing stock

Everything is in `assets/catalog.js`.

| field | meaning |
|---|---|
| `id` | URL slug → `product.html?id=<id>` |
| `code` | Display code, stamped on the garment |
| `brand` | Must match an `id` in `SF_BRANDS` |
| `cat` | `hoodies` \| `jackets` \| `shorts` \| `shirts` |
| `cut` | Silhouette shape: `hoodie` \| `jacket` \| `short` \| `shirt` |
| `price` | Number in USD, no symbol |
| `size` | **One** size — the whole product promise |
| `sold` | `true` retires it permanently |
| `g1`, `g2` | The two gradient tones for this piece's forged imagery |
| `specs` | fabric / weight / origin / finish / fit / care |

### Brands

`SF_BRANDS` drives the houses strip, the shop's brand filter, and the line on each product
page.

> **Only list brands you are actually authorised to sell.** Putting a label you don't stock
> on a storefront misrepresents your inventory and flatly contradicts the IP statement on
> `legal.html`. The four houses shipped here are original placeholders — replace them with
> real ateliers you have an agreement with, or with your own labels.

### Why there are no product images

Garments are drawn with CSS `clip-path` and gradients — zero image requests, sharp at any
resolution. When you have real photography, replace the `.card__view--a` / `--b`
backgrounds in `assets/steazy.css`; the scrub-to-reveal cross-fade keeps working.

### The background video

Off by default; the animated gradient carries the hero and the page makes zero video
requests. To enable:

```js
heroVideo: { webm: "assets/loop.webm", mp4: "assets/loop.mp4" }
```

---

## Deploying

Any static host. Push the folder and point the host at it.

- **GitHub Pages** — Settings → Pages → deploy from branch → `/` root
- **Netlify / Vercel / Cloudflare Pages** — connect the repo, no build command

---

## How this was verified

Not "it loaded without errors":

- **QR encoder** — round-trip decoded with OpenCV across versions 1–15, every mask pattern,
  real Solana Pay URLs and Unicode. A self-check validates the spec tables arithmetically;
  it caught two bugs that produced plausible-looking symbols no scanner could read.
- **base58** — checked against the System Program id, the USDC mint, wrapped SOL, and the
  Token and Memo program ids; 2000 generated references confirmed unique and 32 bytes.
- **Payment validation** — run against **real mainnet transactions**: correct amount passes;
  10× demand, wrong recipient, unrelated reference, failed transaction and unknown signature
  all reject with distinct reasons.
- **Checkout** — driven in a real browser end to end, including the QR being screenshotted
  and decoded back to the exact deeplink, plus underpaid / wrong-recipient / failed-tx paths
  confirming they never reach the confirmation screen and never retire a garment.
- **Accessibility** — full `prefers-reduced-motion` path, keyboard-operable turntable,
  `Escape` closes modals, focus-visible outlines throughout.
