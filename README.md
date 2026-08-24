# STEAZYFLOW

A 1-of-1 streetwear storefront. Static, dependency-free, deployable anywhere that serves files.

```
index.html      Landing page — hero, categories, featured gallery, codex, newsletter
shop.html       The gallery — filterable, deep-linkable (?cat=hoodies)
product.html    The exhibit — data-driven (?id=voidwash-hoodie), drag-to-rotate turntable
legal.html      Shipping, returns, sizing, care, authenticity, IP, terms, privacy
assets/
  catalog.js    ← THE ONLY FILE YOU EDIT TO MANAGE STOCK
  steazy.css    Design system
  steazy.js     Shared interactions (glow, parallax, scrub, variable type, reveals)
  store.js      Bag, scarcity locks, reservation timer, checkout modal, payment routing
```

No build step. No framework. One external request (the Inter Tight variable font).

---

## Run it locally

```bash
cd steazyflow
python3 -m http.server 8000
# open http://localhost:8000
```

Open it over `http://`, not `file://` — `product.html` reads its `?id=` query string and
some browsers restrict that on the file protocol.

---

## Managing stock

Everything lives in `assets/catalog.js`. To add a piece, copy an object and change the fields:

| field | meaning |
|---|---|
| `id` | URL slug — becomes `product.html?id=<id>` |
| `code` | Display code, stamped on the garment (`SF—013`) |
| `cat` | `hoodies` \| `jackets` \| `shorts` \| `shirts` |
| `cut` | Silhouette shape: `hoodie` \| `jacket` \| `short` \| `shirt` |
| `price` | Number, no symbol |
| `size` | **One** size — the whole product promise |
| `sold` | `true` retires it from the floor permanently |
| `pay` | Stripe Payment Link URL, or `null` for demo mode |
| `g1`, `g2` | The two gradient tones for this piece's forged imagery |
| `desc` | Supports `<em>` for emphasis |
| `specs` | fabric / weight / origin / finish / fit / care |

Store-wide settings (currency, shipping rates, reservation window, drop day) are in
`SF_CONFIG` at the top of the same file.

### Why there are no product images

Garments are rendered from CSS `clip-path` silhouettes plus per-piece gradients — zero
image requests, sharp at any resolution. When you have real photography, replace
`.card__view--a` / `--b` backgrounds in `assets/steazy.css` with your images and keep the
scrub-to-reveal cross-fade as-is.

### The background video

Off by default — the animated CSS gradient carries the hero and the page makes **zero**
video requests. To enable it, drop an 8-second graded loop under 2.5 MB into `assets/`
and point `SF_CONFIG` at it:

```js
heroVideo: { webm: "assets/loop.webm", mp4: "assets/loop.mp4" }
```

Sources are injected at runtime, so an unconfigured site never logs a 404. If the file
fails to load anyway, the site detects it and falls back to the gradient.

---

## Taking real money

Card details never touch this site in any configuration. Pick one of two routes.

### Route A — Stripe Payment Links (zero backend, single-piece orders)

Best fit for a 1-of-1 label where most orders are one garment.

1. Stripe Dashboard → **Product catalogue** → add each piece (name, code, price, one unit).
2. For each, create a **Payment Link**.
3. Paste it into that piece's `pay` field in `catalog.js`.
4. Set `live: true` in `SF_CONFIG` to remove the demo badges.

Checkout collects the customer's details, then hands off to Stripe's hosted page with the
email pre-filled. Set the Payment Link to collect the shipping address and to limit
quantity to 1.

**Limitation:** a Payment Link covers one product, so multi-piece bags need Route B. The
checkout tells the customer this rather than failing silently.

### Route B — Stripe Checkout Session (multi-piece, needs one small function)

Deploy a serverless function that creates a Checkout Session, then point at it:

```js
// in SF_CONFIG
checkoutEndpoint: "https://your-project.vercel.app/api/checkout"
```

`store.js` POSTs `{ items, shipping, customer }` and redirects to the `url` you return.
Minimal Vercel implementation:

```js
// api/checkout.js
import Stripe from "stripe";
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const { items, shipping, customer } = req.body;

  // Re-price server-side from your own source of truth. NEVER trust prices
  // sent by the browser.
  const line_items = items.map(i => ({
    price_data: {
      currency: "usd",
      unit_amount: lookupPriceInCents(i.id),
      product_data: { name: `${i.name} — ${i.code} (1 of 1)` }
    },
    quantity: 1
  }));

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items,
    customer_email: customer.email,
    shipping_address_collection: { allowed_countries: ["GB", "US", "JP", "DE", "FR"] },
    success_url: "https://yourdomain.com/shop.html?paid=1",
    cancel_url: "https://yourdomain.com/shop.html"
  });

  res.json({ url: session.url });
}
```

Set `STRIPE_SECRET_KEY` as an environment variable. It must never appear in client code.

### Before you take a real payment

- [ ] Re-price server-side (Route B) — prices in `catalog.js` are client-visible and editable
- [ ] Mark pieces `sold: true` in `catalog.js` after each sale, or move stock to a real
      datastore — the current sold-out lock is per-browser `localStorage`, which is enough
      to stop one person double-buying but **cannot stop two people buying the same piece**
- [ ] Add a Stripe webhook on `checkout.session.completed` to retire pieces automatically
- [ ] Have a solicitor review `legal.html` and insert your company details and tax number
- [ ] Confirm your statutory cooling-off obligations for your jurisdiction

---

## Deploying

Any static host works. Push the folder and point the host at it.

- **GitHub Pages** — Settings → Pages → deploy from branch → `/` root
- **Netlify / Vercel** — drag the folder in, or connect the repo; no build command
- **Cloudflare Pages** — connect the repo, leave build settings empty

---

## Accessibility and performance

- Full `prefers-reduced-motion` path: cursor glow, grain, turntable idle spin and all
  transitions are disabled
- Turntable is keyboard operable (arrow keys) and the plinth is focusable with a label
- Modal and drawer close on `Escape`, scrim click, and trap page scroll while open
- One shared `requestAnimationFrame` loop for all pointer motion; scroll handlers are
  rAF-throttled and skip off-screen elements
- All listeners `{ passive: true }` where they don't call `preventDefault`
- Transform/opacity-only animation; the turntable idle spin pauses via `IntersectionObserver`
  when scrolled out of view
