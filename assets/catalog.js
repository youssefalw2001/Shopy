/* ============================================================================
   STEAZYFLOW — CATALOG + STORE CONFIG
   ----------------------------------------------------------------------------
   THIS IS THE ONLY FILE YOU EDIT TO MANAGE STOCK.

   Every piece is 1-of-1: one garment, cut once, in ONE size. That is the whole
   product promise, so `size` is a single string, not an array.

   TO TAKE REAL MONEY:
     1. Create a Stripe account -> Product catalog -> add each piece.
     2. For each piece create a **Payment Link** (Stripe hosts the checkout,
        so card data never touches this site and you stay out of PCI scope).
     3. Paste the link into `pay` below.
     Any piece with `pay: null` runs in DEMO mode: the flow completes and
     records the order locally but takes no money. See README.md.
   ========================================================================== */

window.SF_CONFIG = {
  brand:      "SteazyFlow",
  currency:   "USD",
  symbol:     "$",

  /* shipping */
  freeShipOver: 400,
  shipFlat:     18,
  shipExpress:  42,

  /* how long a 1-of-1 stays held in the bag before it returns to the floor */
  reserveMinutes: 10,

  /* next drop: day of week (0=Sun ... 5=Fri) + hour, local time */
  dropDay:  5,
  dropHour: 20,

  /* Hero background film. Leave null and the animated CSS gradient carries the
     hero with zero network requests. Set both keys once you have a loop:
       heroVideo: { webm: "assets/loop.webm", mp4: "assets/loop.mp4" }        */
  heroVideo: null,

  /* set true once real Stripe links are in place — hides all DEMO badges */
  live: false,

  contact: "studio@steazyflow.com"
};

window.SF_CATALOG = [
  {
    id:    "voidwash-hoodie",
    code:  "SF—001",
    name:  "Voidwash Hoodie",
    cat:   "hoodies",
    cut:   "hoodie",
    price: 480,
    size:  "L",
    sold:  false,
    pay:   null,
    g1:    "#2E2E3A",
    g2:    "rgba(124,92,255,.55)",
    lead:  "Drop 001 — Live",
    desc:  "Hand-dipped in a four-stage void wash until the black collapses into itself. <em>Cut once, in one size.</em> The hood is double-layered and weighted so it holds its shape standing still — designed to read as architecture from across a dark room.",
    specs: {
      fabric: "480gsm loopback cotton, organic, undyed base",
      weight: "820g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "4-stage reactive void wash, hand-agitated",
      fit:    "Boxed shoulder, cropped body, 68cm back length",
      care:   "Cold hand wash separately. Do not tumble. The wash will keep moving for the first year — that is the point."
    }
  },
  {
    id:    "chrome-shell-jacket",
    code:  "SF—002",
    name:  "Chrome Shell Jacket",
    cat:   "jackets",
    cut:   "jacket",
    price: 920,
    size:  "M",
    sold:  false,
    pay:   null,
    g1:    "#26262F",
    g2:    "rgba(185,166,255,.5)",
    lead:  "Drop 001",
    desc:  "A liquid-metal shell bonded to a matte inner membrane. Catches every light source in the room and throws it back cold. <em>Fully sealed seams, storm-rated.</em> The only one in this colourway that will ever exist.",
    specs: {
      fabric: "3-layer bonded nylon ripstop, aluminised face",
      weight: "640g finished",
      origin: "Cut & sewn in Osaka, Japan",
      finish: "Vacuum-metallised face, matte PU inner",
      fit:    "Oversized, dropped shoulder, 74cm back length",
      care:   "Wipe clean only. Never iron the metallised face."
    }
  },
  {
    id:    "raveline-short",
    code:  "SF—003",
    name:  "Raveline Short",
    cat:   "shorts",
    cut:   "short",
    price: 310,
    size:  "S",
    sold:  false,
    pay:   null,
    g1:    "#2A2A31",
    g2:    "rgba(90,70,220,.5)",
    lead:  "Drop 001",
    desc:  "Built for the 4am room. Bonded side vents open as you move and a reflective inner stripe catches strobe at exactly the wrong moment. <em>Weightless, unlined, unrepeatable.</em>",
    specs: {
      fabric: "Technical mesh over 210gsm brushed cotton",
      weight: "240g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "Bonded vents, 3M reflective inner tape",
      fit:    "Mid-thigh, elasticated drawcord waist",
      care:   "Cold machine wash. Air dry."
    }
  },
  {
    id:    "nightflow-shirt",
    code:  "SF—004",
    name:  "Nightflow Shirt",
    cat:   "shirts",
    cut:   "shirt",
    price: 395,
    size:  "L",
    sold:  false,
    pay:   null,
    g1:    "#31313B",
    g2:    "rgba(124,92,255,.42)",
    lead:  "Drop 001",
    desc:  "Cupro that moves like poured mercury. Cut on a half-bias so the body drapes off the shoulder instead of hanging from it. <em>Hidden placket, no visible hardware.</em>",
    specs: {
      fabric: "100% cupro, sand-washed",
      weight: "180g finished",
      origin: "Cut & sewn in Como, Italy",
      finish: "Sand-wash, concealed placket",
      fit:    "Relaxed, half-bias body, 72cm back length",
      care:   "Dry clean recommended. Cool iron inside out."
    }
  },
  {
    id:    "slipstream-hoodie",
    code:  "SF—005",
    name:  "Slipstream Hoodie",
    cat:   "hoodies",
    cut:   "hoodie",
    price: 520,
    size:  "XL",
    sold:  false,
    pay:   null,
    g1:    "#232329",
    g2:    "rgba(160,140,255,.46)",
    lead:  "Drop 001",
    desc:  "Panelled along the airflow lines of a body in motion — nine pieces where most hoodies use four. <em>The seams are the graphic.</em> Nothing is printed on this garment.",
    specs: {
      fabric: "520gsm double-face french terry",
      weight: "910g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "9-panel construction, flatlocked throughout",
      fit:    "Oversized, 76cm back length",
      care:   "Cold hand wash. Dry flat."
    }
  },
  {
    id:    "mercury-track-jacket",
    code:  "SF—006",
    name:  "Mercury Track Jacket",
    cat:   "jackets",
    cut:   "jacket",
    price: 740,
    size:  "L",
    sold:  false,
    pay:   null,
    g1:    "#2B2B36",
    g2:    "rgba(185,166,255,.44)",
    lead:  "Drop 001",
    desc:  "A track silhouette rebuilt in coated jersey with a lavender bleed running the length of both sleeves. <em>The bleed was hand-poured</em> — it cannot be reproduced, which is why there is only one.",
    specs: {
      fabric: "Coated viscose jersey, 320gsm",
      weight: "520g finished",
      origin: "Cut & sewn in Osaka, Japan",
      finish: "Hand-poured pigment bleed, YKK Excella hardware",
      fit:    "True to size, 70cm back length",
      care:   "Cold hand wash inside out. Do not bleach."
    }
  },
  {
    id:    "static-cargo-short",
    code:  "SF—007",
    name:  "Static Cargo Short",
    cat:   "shorts",
    cut:   "short",
    price: 340,
    size:  "M",
    sold:  false,
    pay:   null,
    g1:    "#28282F",
    g2:    "rgba(110,90,240,.48)",
    lead:  "Drop 001",
    desc:  "Six pockets, none of them where you expect. Ripstop treated until it holds a crease like paper and rustles like interference. <em>Sits low, moves loud.</em>",
    specs: {
      fabric: "Waxed cotton ripstop, 280gsm",
      weight: "460g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "Paper-hand wax treatment, bar-tacked stress points",
      fit:    "Loose, below knee, 32cm inseam",
      care:   "Spot clean. Re-wax annually."
    }
  },
  {
    id:    "obsidian-overshirt",
    code:  "SF—008",
    name:  "Obsidian Overshirt",
    cat:   "shirts",
    cut:   "shirt",
    price: 460,
    size:  "M",
    sold:  false,
    pay:   null,
    g1:    "#242429",
    g2:    "rgba(140,120,255,.4)",
    lead:  "Drop 001",
    desc:  "Heavy enough to wear as outerwear, cut clean enough to wear alone. Resin-coated so it reads glassy under direct light. <em>Numbered at the inner yoke.</em>",
    specs: {
      fabric: "340gsm resin-coated cotton twill",
      weight: "680g finished",
      origin: "Cut & sewn in Como, Italy",
      finish: "Resin glaze, hand-numbered yoke stamp",
      fit:    "Boxy overshirt, 75cm back length",
      care:   "Dry clean only. The glaze will craze over time."
    }
  },
  {
    id:    "ghostline-hoodie",
    code:  "SF—009",
    name:  "Ghostline Hoodie",
    cat:   "hoodies",
    cut:   "hoodie",
    price: 500,
    size:  "M",
    sold:  true,
    pay:   null,
    g1:    "#1F1F25",
    g2:    "rgba(120,100,230,.36)",
    lead:  "Archive",
    desc:  "Tonal embroidery that only resolves at an angle — invisible head-on, unmistakable in profile. <em>Claimed within four minutes of Drop 001 opening.</em>",
    specs: {
      fabric: "460gsm brushed loopback cotton",
      weight: "790g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "Tonal 3D puff embroidery, angle-reactive",
      fit:    "Boxed, 70cm back length",
      care:   "Cold hand wash. Dry flat."
    }
  },
  {
    id:    "fracture-shell",
    code:  "SF—010",
    name:  "Fracture Shell",
    cat:   "jackets",
    cut:   "jacket",
    price: 1180,
    size:  "S",
    sold:  true,
    pay:   null,
    g1:    "#25252E",
    g2:    "rgba(100,80,230,.34)",
    lead:  "Archive",
    desc:  "The heaviest build in the archive. Laser-cut fracture panels bonded over a sealed inner shell — <em>eleven weeks on one garment.</em> Claimed on release.",
    specs: {
      fabric: "4-layer laminate, laser-cut face panels",
      weight: "1.2kg finished",
      origin: "Cut & sewn in Osaka, Japan",
      finish: "Laser-cut bonded fracture panelling, fully taped",
      fit:    "Oversized, 78cm back length",
      care:   "Professional clean only."
    }
  },
  {
    id:    "flux-short",
    code:  "SF—011",
    name:  "Flux Short",
    cat:   "shorts",
    cut:   "short",
    price: 280,
    size:  "L",
    sold:  false,
    pay:   null,
    g1:    "#2C2C34",
    g2:    "rgba(150,130,255,.44)",
    lead:  "Drop 001",
    desc:  "The quietest thing we make. Single-panel front, no side seam, raw-edge hem left to fray on its own schedule. <em>It will not look like this in a year.</em>",
    specs: {
      fabric: "260gsm garment-dyed heavy jersey",
      weight: "300g finished",
      origin: "Cut & sewn in Porto, Portugal",
      finish: "Seamless side, raw fray hem",
      fit:    "Above knee, 26cm inseam",
      care:   "Cold machine wash. Air dry."
    }
  },
  {
    id:    "signal-shirt",
    code:  "SF—012",
    name:  "Signal Shirt",
    cat:   "shirts",
    cut:   "shirt",
    price: 420,
    size:  "XL",
    sold:  false,
    pay:   null,
    g1:    "#2F2F38",
    g2:    "rgba(170,150,255,.46)",
    lead:  "Drop 001",
    desc:  "Silk-cotton with a lavender warp that only shows when the fabric folds. <em>Every crease throws colour.</em> Cut from the last of the roll — there is no more of this cloth.",
    specs: {
      fabric: "Silk-cotton, lavender warp / black weft",
      weight: "210g finished",
      origin: "Cut & sewn in Como, Italy",
      finish: "Two-tone warp weave, mother-of-pearl buttons",
      fit:    "Relaxed, 73cm back length",
      care:   "Cold hand wash. Cool iron."
    }
  }
];

/* --- category metadata (used by the landing page split panels) ----------- */
window.SF_CATS = [
  { id:"hoodies", name:"Hoodies",  cut:"hoodie", cg:"rgba(124,92,255,.42)" },
  { id:"jackets", name:"Jackets",  cut:"jacket", cg:"rgba(185,166,255,.34)" },
  { id:"shorts",  name:"Shorts",   cut:"short",  cg:"rgba(90,70,220,.42)" },
  { id:"shirts",  name:"Shirts",   cut:"shirt",  cg:"rgba(150,130,255,.36)" }
];
