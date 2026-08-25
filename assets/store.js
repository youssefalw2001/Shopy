/* ============================================================================
   STEAZYFLOW — STORE ENGINE
   Bag state · 1-of-1 scarcity locks · reservation timer · checkout modal
   ----------------------------------------------------------------------------
   The drawer and the checkout modal are INJECTED by this file, so every page
   gets an identical, always-in-sync checkout without duplicating markup.

   PAYMENT — SOLANA FIRST
     Step 3 builds a Solana Pay transfer request, renders it as a QR plus a
     wallet deeplink, then watches the chain for a transaction carrying the
     order's unique reference and validates the amount that actually landed.

     Rails: USDC (1:1 with the listed price, no oracle) and SOL (live rate,
     locked at quote time). An optional card rail appears only if
     SF_CONFIG.card.checkoutEndpoint is set.

   ── THE TRUST BOUNDARY ──────────────────────────────────────────────────────
   This verification runs in the BUYER'S browser. A confirmed-looking checkout
   is not proof of payment. Every order stores a reference pubkey and a
   transaction signature — verify those on chain yourself before shipping.
   ========================================================================== */
(function (w, d) {
  "use strict";

  var CFG = w.SF_CONFIG || {};
  var CAT = w.SF_CATALOG || [];

  var K_BAG   = "sf_bag";
  var K_SOLD  = "sf_sold";
  var K_ORDER = "sf_orders";

  var RESERVE_MS = (CFG.reserveMinutes || 10) * 60 * 1000;

  /* ==================== storage helpers ================================== */
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; }
    catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ }
  }

  /* Pieces claimed in a previous session stay claimed — a 1-of-1 that sold
     must never reappear as available. */
  (function mergeSold() {
    var sold = read(K_SOLD, []);
    if (!sold.length) return;
    for (var i = 0; i < CAT.length; i++) {
      if (sold.indexOf(CAT[i].id) > -1) CAT[i].sold = true;
    }
  })();

  /* ==================== bag state ======================================= */
  var bag = read(K_BAG, []);          // [{ id, at }]

  function prune() {
    var before = bag.length;
    var now = Date.now();
    bag = bag.filter(function (l) {
      var p = find(l.id);
      return p && !p.sold && (now - l.at) < RESERVE_MS;
    });
    if (bag.length !== before) write(K_BAG, bag);
    return before - bag.length;
  }

  function find(id) {
    for (var i = 0; i < CAT.length; i++) if (CAT[i].id === id) return CAT[i];
    return null;
  }

  function has(id) {
    for (var i = 0; i < bag.length; i++) if (bag[i].id === id) return true;
    return false;
  }

  function lines() {
    return bag.map(function (l) { return find(l.id); }).filter(Boolean);
  }

  function subtotal() {
    return lines().reduce(function (s, p) { return s + p.price; }, 0);
  }

  var shipMode = "standard";
  function shipping() {
    var sub = subtotal();
    if (!sub) return 0;
    if (shipMode === "express") return CFG.shipExpress || 42;
    return sub >= (CFG.freeShipOver || 400) ? 0 : (CFG.shipFlat || 18);
  }
  function total() { return subtotal() + shipping(); }

  /* the reservation clock runs from the OLDEST line in the bag */
  function expiresAt() {
    if (!bag.length) return 0;
    var oldest = bag.reduce(function (a, b) { return a.at < b.at ? a : b; });
    return oldest.at + RESERVE_MS;
  }

  /* ==================== mutations ======================================= */
  function add(id) {
    var p = find(id);
    if (!p) return false;
    if (p.sold) { SF.toast("That piece is already claimed", "err"); return false; }
    if (has(id)) { SF.toast("Already held in your bag"); return false; }
    bag.push({ id: id, at: Date.now() });
    write(K_BAG, bag);
    render();
    SF.toast(p.name + " held for " + (CFG.reserveMinutes || 10) + " min");
    return true;
  }

  function remove(id) {
    bag = bag.filter(function (l) { return l.id !== id; });
    write(K_BAG, bag);
    render();
  }

  function toggle(id) {
    if (has(id)) { remove(id); SF.toast("Released back to the floor"); }
    else add(id);
  }

  function clear() { bag = []; write(K_BAG, bag); render(); }

  /* ==================== injected markup ================================= */
  var COUNTRIES = ["United Kingdom", "United States", "Japan", "France", "Germany",
    "Italy", "Spain", "Netherlands", "Belgium", "Sweden", "Denmark", "Norway",
    "Switzerland", "Austria", "Ireland", "Portugal", "Canada", "Australia",
    "New Zealand", "South Korea", "Singapore", "Hong Kong SAR China", "United Arab Emirates", "Other"];

  function shell() {
    if (d.querySelector("[data-sf-shell]")) return;

    var opts = COUNTRIES.map(function (c) {
      return '<option value="' + SF.esc(c) + '">' + SF.esc(c) + '</option>';
    }).join("");

    var el = d.createElement("div");
    el.setAttribute("data-sf-shell", "");
    el.innerHTML = '' +
      /* ---------------- scrim + drawer ---------------- */
      '<div class="scrim" data-scrim></div>' +

      '<aside class="drawer" data-drawer role="dialog" aria-modal="true" aria-label="Your bag" tabindex="-1">' +
        '<div class="drawer__head">' +
          '<h2>The Bag</h2>' +
          '<span class="mono-sm dimmer" data-bagn>0 pieces</span>' +
          '<button class="x" type="button" data-close-bag aria-label="Close bag"></button>' +
        '</div>' +
        '<div class="drawer__body" data-baglines></div>' +
        '<div class="drawer__foot" data-bagfoot></div>' +
      '</aside>' +

      /* ---------------- checkout modal ---------------- */
      '<div class="modal" data-modal role="dialog" aria-modal="true" aria-label="Checkout">' +
        '<div class="modal__scrim" data-close-modal></div>' +
        '<div class="modal__card">' +
          '<div class="modal__head">' +
            '<h2>Checkout</h2>' +
            '<span class="mono-sm acc" data-reserve-mini></span>' +
            '<button class="x" type="button" data-close-modal aria-label="Close checkout"></button>' +
          '</div>' +

          '<div class="steps" data-steps>' +
            '<div class="steps__i is-on" data-step-i="1"><b>1</b><span>Pieces</span></div>' +
            '<div class="steps__i" data-step-i="2"><b>2</b><span>Details</span></div>' +
            '<div class="steps__i" data-step-i="3"><b>3</b><span>Payment</span></div>' +
          '</div>' +

          '<div class="modal__body">' +
            /* ---- step 1 ---- */
            '<div class="pane is-on" data-pane="1">' +
              '<div class="mini" data-minibag></div>' +
              '<div class="note">' +
                '<span>Each piece is <b>one of one</b>. Once this order completes it is ' +
                'removed from the floor permanently and cannot be remade.</span>' +
              '</div>' +
            '</div>' +

            /* ---- step 2 ---- */
            '<div class="pane" data-pane="2">' +
              '<div class="field" data-f="email">' +
                '<label for="sf-email">Email — where the receipt goes</label>' +
                '<input id="sf-email" type="email" name="email" autocomplete="email" placeholder="you@domain.com" required>' +
                '<span class="field__err">Enter a valid email address</span>' +
              '</div>' +
              '<div class="row2">' +
                '<div class="field" data-f="first">' +
                  '<label for="sf-first">First name</label>' +
                  '<input id="sf-first" name="first" autocomplete="given-name" required>' +
                  '<span class="field__err">Required</span>' +
                '</div>' +
                '<div class="field" data-f="last">' +
                  '<label for="sf-last">Last name</label>' +
                  '<input id="sf-last" name="last" autocomplete="family-name" required>' +
                  '<span class="field__err">Required</span>' +
                '</div>' +
              '</div>' +
              '<div class="field" data-f="addr1">' +
                '<label for="sf-addr1">Address</label>' +
                '<input id="sf-addr1" name="addr1" autocomplete="address-line1" required>' +
                '<span class="field__err">Required</span>' +
              '</div>' +
              '<div class="field" data-f="addr2">' +
                '<label for="sf-addr2">Apartment, floor <span class="dimmer">— optional</span></label>' +
                '<input id="sf-addr2" name="addr2" autocomplete="address-line2">' +
                '<span class="field__err"></span>' +
              '</div>' +
              '<div class="row3">' +
                '<div class="field" data-f="city">' +
                  '<label for="sf-city">City</label>' +
                  '<input id="sf-city" name="city" autocomplete="address-level2" required>' +
                  '<span class="field__err">Required</span>' +
                '</div>' +
                '<div class="field" data-f="post">' +
                  '<label for="sf-post">Postcode</label>' +
                  '<input id="sf-post" name="post" autocomplete="postal-code" required>' +
                  '<span class="field__err">Required</span>' +
                '</div>' +
                '<div class="field" data-f="country">' +
                  '<label for="sf-country">Country</label>' +
                  '<select id="sf-country" name="country" autocomplete="country-name">' + opts + '</select>' +
                  '<span class="field__err"></span>' +
                '</div>' +
              '</div>' +
            '</div>' +

            /* ---- step 3: payment, fully rendered by renderPay() ---- */
            '<div class="pane" data-pane="3"><div data-pay></div></div>' +

            /* ---- done ---- */
            '<div class="pane" data-pane="4">' +
              '<div class="done">' +
                '<div class="done__seal">' +
                  '<svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">' +
                  '<path d="M6 13.4l4.4 4.4L20 8.2" stroke="#B9A6FF" stroke-width="1.6" ' +
                  'stroke-linecap="round" stroke-linejoin="round"/></svg>' +
                '</div>' +
                '<h3>It\u2019s yours. Only yours.</h3>' +
                '<p data-done-copy></p>' +
                '<div class="done__no" data-done-no></div>' +
                '<div data-done-chain></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="modal__foot" data-foot></div>' +
        '</div>' +
      '</div>' +

      '<div class="toasts" aria-live="polite"></div>';

    d.body.appendChild(el);
  }

  /* ==================== rendering ======================================= */
  var step = 1;

  function renderBagLines() {
    var host = d.querySelector("[data-baglines]");
    if (!host) return;
    var L = lines();

    if (!L.length) {
      host.innerHTML = '' +
        '<div class="bag-empty">' +
          '<p>Nothing held. Every piece is cut once — when it goes, it goes.</p>' +
          '<a class="glitch" href="shop.html">' +
            '<span class="glitch__label" data-text="Enter the gallery">Enter the gallery</span>' +
            '<span class="glitch__arrow" aria-hidden="true"></span>' +
          '</a>' +
        '</div>';
      return;
    }

    host.innerHTML = L.map(function (p) {
      return '' +
        '<div class="bagline">' +
          '<div class="bagline__thumb" style="--g1:' + SF.esc(p.g1) + '">' + SF.cutHTML(p) + '</div>' +
          '<div class="bagline__t">' +
            '<h3>' + SF.esc(p.name) + '</h3>' +
            '<p>' + SF.esc(p.code) + ' — Size ' + SF.esc(p.size) + '</p>' +
            '<p class="acc">Qty 1/1 — held</p>' +
          '</div>' +
          '<div class="bagline__r">' +
            '<b>' + SF.money(p.price) + '</b>' +
            '<button class="rm" type="button" data-rm="' + SF.esc(p.id) + '">Release</button>' +
          '</div>' +
        '</div>';
    }).join("");
  }

  function renderBagFoot() {
    var host = d.querySelector("[data-bagfoot]");
    if (!host) return;
    var sub = subtotal();

    if (!sub) {
      host.innerHTML = '<div class="sumrow"><span>Subtotal</span><span>' + SF.money(0) + '</span></div>';
      return;
    }
    var ship = shipping();
    host.innerHTML = '' +
      '<div class="reserve" data-reserve>' +
        '<span>Held for you</span><b data-reserve-t>--:--</b>' +
      '</div>' +
      '<div class="sumrow"><span>Subtotal</span><span>' + SF.money(sub) + '</span></div>' +
      '<div class="sumrow"><span>Shipping</span><span>' +
        (ship === 0 ? "Complimentary" : SF.money(ship)) + '</span></div>' +
      '<div class="sumrow sumrow--total"><span>Total</span><b>' + SF.money(sub + ship) + '</b></div>' +
      '<button class="glitch glitch--solid glitch--block" type="button" data-checkout>' +
        '<span class="glitch__label" data-text="Checkout">Checkout</span>' +
        '<span class="glitch__arrow" aria-hidden="true"></span>' +
      '</button>' +
      '<p class="mono-sm dimmer" style="margin:0;text-align:center">' +
        'Duties &amp; taxes shown at payment</p>';
  }

  function renderMiniBag() {
    var host = d.querySelector("[data-minibag]");
    if (!host) return;
    host.innerHTML = lines().map(function (p) {
      return '' +
        '<div class="mini__row">' +
          '<div class="sw" style="--g1:' + SF.esc(p.g1) + '">' + SF.cutHTML(p) + '</div>' +
          '<span>' + SF.esc(p.name) + ' <em>' + SF.esc(p.code) + ' / ' + SF.esc(p.size) + '</em></span>' +
          '<b>' + SF.money(p.price) + '</b>' +
        '</div>';
    }).join("") || '<p class="mono dimmer">Your bag is empty</p>';
  }

  /* ==================== payment rails =================================== */
  var SOL = CFG.solana || {};
  var rail = SOL.defaultRail || "usdc";
  var payState = "quote";        /* quote | waiting */
  var quote = null;              /* { rail, usd, amount, rate, decimals } */
  var payCtx = null;             /* { reference, url, no, info, watcher } */

  var RAIL_LABEL = { usdc: "USDC", sol: "SOL", card: "Card" };

  function railList() {
    var list = (SOL.rails || ["usdc"]).slice();
    if (CFG.card && CFG.card.checkoutEndpoint) list.push("card");
    return list;
  }

  /* SOL is quoted to 6dp: plenty of precision, and it keeps the payment URL
     short enough to stay in a low QR version. */
  function railDp(r) { return r === "sol" ? 6 : 2; }

  /* USDC is 1:1 with the listed price so it needs no oracle. SOL does, which
     is why this is async and can fail. */
  function refreshQuote() {
    var usd = total();
    if (rail === "card") { quote = { rail: "card", usd: usd }; return Promise.resolve(quote); }
    if (rail === "usdc") {
      quote = { rail: "usdc", usd: usd, rate: 1,
                amount: Math.round(usd * 100) / 100,
                decimals: SOL.usdcDecimals == null ? 6 : SOL.usdcDecimals };
      return Promise.resolve(quote);
    }
    return SFSol.solUsd().then(function (rate) {
      quote = { rail: "sol", usd: usd, rate: rate,
                amount: SFSol.usdToSol(usd, rate, 6),
                decimals: SOL.solDecimals == null ? 9 : SOL.solDecimals };
      return quote;
    });
  }

  function amountLabel(q) {
    if (!q) return "\u2026";
    if (q.rail === "card") return SF.money(q.usd);
    return SFSol.fmtAmount(q.amount, railDp(q.rail)) + " " + RAIL_LABEL[q.rail];
  }

  function renderSummary() {
    var host = d.querySelector("[data-summary]");
    if (!host) return;
    var sub = subtotal(), ship = shipping();
    var rows = '' +
      '<div class="mini__row"><span>Pieces <em>' + bag.length + '</em></span><b>' + SF.money(sub) + '</b></div>' +
      '<div class="mini__row"><span>Shipping <em>' + shipMode + '</em></span><b>' +
        (ship === 0 ? "Free" : SF.money(ship)) + '</b></div>' +
      '<div class="mini__row"><span>Total</span><b>' + SF.money(sub + ship) + '</b></div>';

    if (quote && quote.rail !== "card") {
      rows += '<div class="mini__row"><span>Due in <em>' + RAIL_LABEL[quote.rail] +
              '</em></span><b class="acc">' + amountLabel(quote) + '</b></div>';
      if (quote.rail === "sol") {
        rows += '<div class="mini__row"><span class="mono-sm dimmer">1 SOL = ' +
                SF.money(quote.rate) + ", locked for this order</span><b></b></div>";
      }
    }
    host.innerHTML = rows;
  }

  /* ---- step 3: the quote view ---- */
  function renderPay() {
    var host = d.querySelector("[data-pay]");
    if (!host) return;
    if (payState === "waiting") { renderPayWaiting(host); return; }

    var st = SFSol.ready();
    var list = railList();
    var opts = list.map(function (r) {
      return '<button class="opt" type="button" data-rail="' + r + '" aria-pressed="' +
             (r === rail) + '">' + RAIL_LABEL[r] + '</button>';
    }).join("");

    var notice = "";
    if (rail !== "card" && !st.ok) {
      notice =
        '<div class="note note--warn" data-pay-unconfigured>' +
          '<span><b>' +
          (st.reason === "bad-wallet" ? "That wallet address is not valid."
                                      : "No merchant wallet is set.") +
          '</b> This store cannot request a real payment yet. Put your Solana ' +
          'address in <code>solana.recipient</code> in <code>assets/catalog.js</code>. ' +
          'You can still walk the whole flow — the order is recorded locally and ' +
          '<b>no payment is requested</b>.</span>' +
        '</div>';
    }

    host.innerHTML =
      '<div class="field">' +
        '<label>Delivery</label>' +
        '<div class="opts" data-ship>' +
          '<button class="opt" type="button" data-ship-opt="standard" aria-pressed="' +
            (shipMode === "standard") + '">Standard \u2014 3\u20135 days</button>' +
          '<button class="opt" type="button" data-ship-opt="express" aria-pressed="' +
            (shipMode === "express") + '">Express \u2014 48h</button>' +
        '</div>' +
      '</div>' +
      (list.length > 1 ?
        '<div class="field">' +
          '<label>Pay with</label>' +
          '<div class="opts" data-rails>' + opts + '</div>' +
        '</div>' : "") +
      '<div class="mini" data-summary></div>' +
      notice +
      '<div class="trust">' +
        (rail === "card"
          ? '<span><i class="tk"></i> Card details never touch this site</span>'
          : '<span><i class="tk"></i> Settles on Solana in seconds</span>' +
            '<span><i class="tk"></i> Non-custodial \u2014 pay from your own wallet</span>') +
        '<span><i class="tk"></i> 14-day returns</span>' +
      '</div>';

    renderSummary();
  }

  /* ---- step 3: the awaiting-payment view ---- */
  function renderPayWaiting(host) {
    var q = quote, ctx = payCtx;
    if (!ctx) { payState = "quote"; renderPay(); return; }

    var qr;
    try {
      qr = SFQR.svg(ctx.url, { quiet: 3, radius: 2 });
    } catch (e) {
      qr = '<p class="mono dimmer" style="padding:20px;text-align:center">' +
           'QR could not be generated \u2014 use the button</p>';
    }

    host.innerHTML =
      '<div class="paynow">' +
        '<div class="paynow__qr">' + qr + '</div>' +
        '<div class="paynow__side">' +
          '<div class="mono dimmer">Send exactly</div>' +
          '<div class="paynow__amt">' + amountLabel(q) + '</div>' +
          '<div class="mono-sm dimmer">' + SF.money(q.usd) + ' total</div>' +
          '<a class="glitch glitch--solid glitch--block" href="' + SF.esc(ctx.url) + '">' +
            '<span class="glitch__label" data-text="Open wallet">Open wallet</span>' +
            '<span class="glitch__arrow" aria-hidden="true"></span>' +
          '</a>' +
          '<p class="mono-sm dimmer" style="margin:0;line-height:1.6">' +
            'Scan with any Solana wallet, or tap to open one on this device.</p>' +
        '</div>' +
      '</div>' +
      '<div class="paywait" data-pay-status>' +
        '<span class="spin spin--dark" aria-hidden="true"></span>' +
        '<span>Watching the chain for your payment\u2026</span>' +
      '</div>' +
      '<div class="spec">' +
        '<div class="spec__row"><div class="spec__k">To</div>' +
          '<div class="spec__v"><code class="brk">' + SF.esc(SOL.recipient) + '</code></div></div>' +
        '<div class="spec__row"><div class="spec__k">Reference</div>' +
          '<div class="spec__v"><code class="brk">' + SF.esc(ctx.reference) + '</code></div></div>' +
        '<div class="spec__row"><div class="spec__k">Network</div>' +
          '<div class="spec__v">' + SF.esc(SOL.cluster || "mainnet-beta") + '</div></div>' +
      '</div>' +
      '<div class="note"><span>The reference is how your transaction is matched to ' +
        'this order. Keep this window open until it confirms.</span></div>';
  }

  function renderFoot() {
    var host = d.querySelector("[data-foot]");
    if (!host) return;

    if (step === 4) {
      host.innerHTML = '' +
        '<a class="back" href="shop.html">Back to the gallery</a>' +
        '<button class="glitch" type="button" data-close-modal style="margin-left:auto">' +
          '<span class="glitch__label" data-text="Done">Done</span>' +
        '</button>';
      return;
    }

    if (step === 3 && payState === "waiting") {
      host.innerHTML = '' +
        '<div class="tot"><span>Awaiting</span><b>' + amountLabel(quote) + '</b></div>' +
        '<button class="back" type="button" data-pay-cancel>Cancel payment</button>';
      return;
    }

    var label = "Continue";
    if (step === 3) {
      label = rail === "card" ? "Pay " + SF.money(total())
            : SFSol.ready().ok ? "Create payment request"
            : "Record order (no payment)";
    }
    var totVal = (step === 3 && quote && quote.rail !== "card")
      ? amountLabel(quote) : SF.money(total());

    host.innerHTML = '' +
      '<div class="tot"><span>' + (step === 3 ? "Total due" : "Bag total") + '</span><b>' +
        totVal + '</b></div>' +
      (step > 1 ? '<button class="back" type="button" data-step-back>Back</button>' : "") +
      '<button class="glitch glitch--solid" type="button" data-step-next' +
        (bag.length ? "" : " disabled") + '>' +
        '<span class="glitch__label" data-text="' + SF.esc(label) + '">' + SF.esc(label) + '</span>' +
        '<span class="glitch__arrow" aria-hidden="true"></span>' +
      '</button>';
  }

  function renderSteps() {
    SF.qsa("[data-step-i]").forEach(function (el) {
      var n = +el.getAttribute("data-step-i");
      el.classList.toggle("is-on", n === step);
      el.classList.toggle("is-done", n < step || step === 4);
    });
    SF.qsa("[data-pane]").forEach(function (el) {
      el.classList.toggle("is-on", +el.getAttribute("data-pane") === step);
    });
  }

  /* card / product-page quantity buttons reflect bag state */
  function renderTriggers() {
    SF.qsa("[data-add]").forEach(function (btn) {
      var id = btn.getAttribute("data-add");
      var inBag = has(id);
      var b = btn.querySelector("b");
      if (b) b.textContent = inBag ? "1" : "0";
      btn.classList.toggle("is-in", inBag);
    });

    SF.qsa("[data-qout]").forEach(function (out) {
      var id = out.getAttribute("data-qout");
      out.innerHTML = "Qty <b>" + (has(id) ? 1 : 0) + "</b>/1";
    });

    SF.qsa("[data-qminus]").forEach(function (b) { b.disabled = !has(b.getAttribute("data-qminus")); });
    SF.qsa("[data-qplus]").forEach(function (b) { b.disabled = has(b.getAttribute("data-qplus")); });

    SF.qsa("[data-add-main]").forEach(function (btn) {
      var id = btn.getAttribute("data-add-main");
      var p = find(id);
      var lbl = btn.querySelector(".glitch__label");
      var txt = !p ? "Unavailable" : p.sold ? "Claimed" : has(id) ? "In your bag — checkout" : "Claim this piece";
      if (lbl) { lbl.textContent = txt; lbl.setAttribute("data-text", txt); }
      btn.classList.toggle("is-off", !!(p && p.sold));
    });
  }

  function renderCount() {
    SF.qsa("[data-bagcount]").forEach(function (el) { el.textContent = bag.length; });
    SF.qsa("[data-bagn]").forEach(function (el) {
      el.textContent = bag.length + (bag.length === 1 ? " piece" : " pieces");
    });
    SF.qsa("[data-bagpill]").forEach(function (el) { el.classList.toggle("is-full", bag.length > 0); });
  }

  function render() {
    prune();
    renderCount();
    renderTriggers();
    renderBagLines();
    renderBagFoot();
    renderMiniBag();
    renderSummary();
    renderFoot();
  }

  /* ==================== reservation clock =============================== */
  function reserveTick() {
    var exp = expiresAt();

    if (bag.length && Date.now() > exp) {
      clear();
      SF.toast("Hold expired — pieces released", "err");
      closeModal();
      return;
    }

    var ms = Math.max(0, exp - Date.now());
    var m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
    var txt = SF.pad(m) + ":" + SF.pad(s);
    var low = ms < 120000;

    SF.qsa("[data-reserve-t]").forEach(function (el) { el.textContent = txt; });
    SF.qsa("[data-reserve]").forEach(function (el) { el.classList.toggle("is-low", low); });
    SF.qsa("[data-reserve-mini]").forEach(function (el) {
      el.textContent = bag.length ? "Held " + txt : "";
    });
  }

  /* ==================== drawer / modal control ========================== */
  function openBag() {
    prune();
    render();
    d.querySelector("[data-scrim]").classList.add("is-open");
    var dr = d.querySelector("[data-drawer]");
    dr.classList.add("is-open");
    d.body.classList.add("is-locked");
    dr.focus();
  }
  function closeBag() {
    d.querySelector("[data-scrim]").classList.remove("is-open");
    d.querySelector("[data-drawer]").classList.remove("is-open");
    if (!d.querySelector("[data-modal]").classList.contains("is-open")) {
      d.body.classList.remove("is-locked");
    }
  }

  function openModal() {
    if (!bag.length) { SF.toast("Your bag is empty", "err"); return; }
    closeBag();
    step = 1;
    renderSteps();
    render();
    d.querySelector("[data-modal]").classList.add("is-open");
    d.body.classList.add("is-locked");
  }
  function closeModal() {
    var m = d.querySelector("[data-modal]");
    if (!m) return;
    m.classList.remove("is-open");
    d.body.classList.remove("is-locked");
    if (step === 4) { step = 1; renderSteps(); render(); }
  }

  /* ==================== validation ====================================== */
  function bad(name, on) {
    var f = d.querySelector('[data-f="' + name + '"]');
    if (f) f.classList.toggle("is-bad", !!on);
  }

  function validateDetails() {
    var ok = true;
    var email = d.getElementById("sf-email");
    var emailOk = email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim());
    bad("email", !emailOk); if (!emailOk) ok = false;

    ["first", "last", "addr1", "city", "post"].forEach(function (n) {
      var el = d.getElementById("sf-" + n);
      var good = el && el.value.trim().length > 0;
      bad(n, !good);
      if (!good) ok = false;
    });

    if (!ok) SF.toast("Check the highlighted fields", "err");
    return ok;
  }

  function details() {
    var g = function (n) {
      var el = d.getElementById("sf-" + n);
      return el ? el.value.trim() : "";
    };
    return {
      email: g("email"), first: g("first"), last: g("last"),
      addr1: g("addr1"), addr2: g("addr2"), city: g("city"),
      post: g("post"), country: g("country")
    };
  }

  /* ==================== payment ========================================= */
  function orderNo() {
    return "SF-" + Date.now().toString(36).toUpperCase().slice(-6);
  }

  function payingBtn(on, label) {
    var btn = d.querySelector("[data-step-next]");
    if (!btn) return;
    btn.disabled = !!on;
    var lbl = btn.querySelector(".glitch__label");
    if (lbl && label) { lbl.textContent = label; lbl.setAttribute("data-text", label); }
  }

  function recordOrder(no, info, payment) {
    var orders = read(K_ORDER, []);
    orders.push({
      no: no, at: Date.now(),
      items: lines().map(function (p) {
        return { id: p.id, code: p.code, name: p.name, price: p.price, brand: p.brand };
      }),
      shipping: shipMode, total: total(), customer: info,
      /* the receipt: reference + signature are what you verify before shipping */
      payment: payment || { rail: "none" }
    });
    write(K_ORDER, orders);

    /* burn the pieces — a 1-of-1 that sold never comes back */
    var sold = read(K_SOLD, []);
    lines().forEach(function (p) {
      p.sold = true;
      if (sold.indexOf(p.id) < 0) sold.push(p.id);
    });
    write(K_SOLD, sold);
  }

  function finish(no, info, payment) {
    var copy = d.querySelector("[data-done-copy]");
    var noEl = d.querySelector("[data-done-no]");
    var chainEl = d.querySelector("[data-done-chain]");
    var n = bag.length;
    var paid = !!(payment && payment.signature);

    recordOrder(no, info, payment);
    clear();

    if (copy) {
      copy.innerHTML = (paid
        ? "Payment confirmed on chain. A receipt is on its way to <strong>" +
          SF.esc(info.email) + "</strong>. "
        : "Recorded locally \u2014 <strong>no payment was taken</strong>. ") +
        n + (n === 1 ? " piece has" : " pieces have") +
        " been retired from the floor and will not be produced again.";
    }
    if (noEl) noEl.textContent = no;
    if (chainEl) {
      chainEl.innerHTML = paid
        ? '<a class="ghost" href="' + SFSol.explorer(payment.signature) +
            '" target="_blank" rel="noopener">View transaction on Solscan</a>' +
          '<p class="mono-sm dimmer brk" style="margin:12px 0 0">' +
            SF.esc(payment.signature) + '</p>'
        : "";
    }

    if (payCtx && payCtx.watcher) payCtx.watcher.cancel();
    payCtx = null;
    payState = "quote";

    step = 4;
    renderSteps();
    render();
  }

  /* Optional card rail — only reachable when an endpoint is configured. */
  function payCard(info) {
    var ep = CFG.card && CFG.card.checkoutEndpoint;
    if (!ep) { SF.toast("Card payments are not configured", "err"); return; }
    payingBtn(true, "Redirecting\u2026");
    fetch(ep, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: lines().map(function (p) {
          return { id: p.id, code: p.code, name: p.name, price: p.price };
        }),
        shipping: shipMode, customer: info
      })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j && j.url) { w.location.href = j.url; return; }
        throw new Error("no url");
      })
      .catch(function () {
        payingBtn(false, "Pay " + SF.money(total()));
        SF.toast("Payment gateway unreachable", "err");
      });
  }

  function pay() {
    var info = details();

    if (rail === "card") { payCard(info); return; }

    var st = SFSol.ready();
    if (!st.ok) {
      /* Unconfigured store. Complete the flow so the operator can test it, but
         never imply money moved — no signature is recorded. */
      payingBtn(true, "Recording\u2026");
      setTimeout(function () {
        finish(orderNo(), info, { rail: "none", unconfigured: st.reason });
      }, 700);
      return;
    }

    payingBtn(true, "Preparing\u2026");

    refreshQuote().then(function (q) {
      var reference = SFSol.newReference();
      var no = orderNo();
      var codes = lines().map(function (p) { return p.code; }).join(", ");

      var url = SFSol.payUrl({
        recipient: SOL.recipient,
        amount: SFSol.fmtAmount(q.amount, railDp(q.rail)),
        splToken: q.rail === "usdc" ? SOL.usdcMint : null,
        reference: reference,
        label: CFG.house || "SteazyFlow",
        message: codes + " \u2014 1 of 1",
        memo: no
      });

      payCtx = { reference: reference, url: url, no: no, info: info };
      payState = "waiting";
      renderPay();
      renderFoot();

      var watcher = SFSol.watch({
        reference: reference,
        recipient: SOL.recipient,
        amount: q.amount,
        splToken: q.rail === "usdc" ? SOL.usdcMint : null,
        decimals: q.decimals,
        onTick: function (ev) {
          var el = d.querySelector("[data-pay-status]");
          if (!el) return;
          if (ev.state === "found") {
            el.innerHTML = '<span class="spin spin--dark" aria-hidden="true"></span>' +
                           '<span>Payment seen \u2014 verifying the amount\u2026</span>';
          } else if (ev.state === "rpc-error") {
            el.innerHTML = '<span class="spin spin--dark" aria-hidden="true"></span>' +
                           '<span>Network busy \u2014 still watching\u2026</span>';
          }
        }
      });
      payCtx.watcher = watcher;

      watcher.promise.then(function (res) {
        if (!payCtx) return;
        finish(payCtx.no, payCtx.info, {
          rail: q.rail, amount: q.amount, usd: q.usd, rate: q.rate,
          reference: reference, signature: res.signature,
          received: res.received, slot: res.slot,
          cluster: SOL.cluster || "mainnet-beta"
        });
      }).catch(function (err) {
        if (!payCtx) return;
        var reason = (err && err.message) || "failed";
        payState = "quote";
        payCtx = null;
        renderPay();
        renderFoot();
        if (reason === "timeout") {
          SF.toast("Payment window expired", "err");
        } else if (reason === "underpaid") {
          var r = (err && err.result) || {};
          SF.toast("Underpaid \u2014 got " + r.received + " of " + r.expected, "err");
        } else {
          SF.toast("Not verified: " + reason, "err");
        }
      });
    }).catch(function (e) {
      payingBtn(false, "Create payment request");
      SF.toast(e && e.message === "no-rate"
        ? "No SOL price available \u2014 pay in USDC"
        : "Could not create the payment request", "err");
    });
  }

  function cancelPayment() {
    if (payCtx && payCtx.watcher) payCtx.watcher.cancel();
    payCtx = null;
    payState = "quote";
    renderPay();
    renderFoot();
    SF.toast("Payment cancelled");
  }

  /* ==================== step machine ==================================== */
  function next() {
    if (step === 1) {
      if (!bag.length) { SF.toast("Your bag is empty", "err"); return; }
      step = 2; renderSteps(); renderFoot();
      var f = d.getElementById("sf-email");
      if (f) setTimeout(function () { f.focus(); }, 240);
      return;
    }
    if (step === 2) {
      if (!validateDetails()) return;
      step = 3;
      payState = "quote";
      renderSteps();
      render();
      renderPay();
      /* the SOL rail needs a live rate, so the quote settles asynchronously */
      refreshQuote().then(function () { renderPay(); renderFoot(); })
                    .catch(function () { quote = null; renderPay(); renderFoot(); });
      return;
    }
    if (step === 3) { pay(); }
  }

  function back() {
    if (step === 3 && payState === "waiting") { cancelPayment(); return; }
    if (step > 1 && step < 4) { step -= 1; renderSteps(); render(); }
  }

  /* ==================== events ========================================== */
  function bind() {
    /* delegated: everything, so injected markup works without rebinding */
    d.addEventListener("click", function (e) {
      var t = e.target;

      var el = t.closest ? t.closest("[data-add]") : null;
      if (el) { e.preventDefault(); toggle(el.getAttribute("data-add")); return; }

      el = t.closest && t.closest("[data-add-main]");
      if (el) {
        e.preventDefault();
        var id = el.getAttribute("data-add-main");
        if (has(id)) { openModal(); }
        else if (add(id)) { openBag(); }
        return;
      }

      el = t.closest && t.closest("[data-qplus]");
      if (el) { e.preventDefault(); add(el.getAttribute("data-qplus")); return; }

      el = t.closest && t.closest("[data-qminus]");
      if (el) { e.preventDefault(); remove(el.getAttribute("data-qminus")); return; }

      el = t.closest && t.closest("[data-rm]");
      if (el) { e.preventDefault(); remove(el.getAttribute("data-rm")); SF.toast("Released back to the floor"); return; }

      if (t.closest && t.closest("[data-open-bag]")) { e.preventDefault(); openBag(); return; }
      if (t.closest && t.closest("[data-close-bag]")) { e.preventDefault(); closeBag(); return; }
      if (t.closest && t.closest("[data-scrim]")) { closeBag(); return; }
      if (t.closest && t.closest("[data-checkout]")) { e.preventDefault(); openModal(); return; }
      if (t.closest && t.closest("[data-close-modal]")) { e.preventDefault(); closeModal(); return; }
      if (t.closest && t.closest("[data-step-next]")) { e.preventDefault(); next(); return; }
      if (t.closest && t.closest("[data-step-back]")) { e.preventDefault(); back(); return; }

      el = t.closest && t.closest("[data-ship-opt]");
      if (el) {
        e.preventDefault();
        shipMode = el.getAttribute("data-ship-opt");
        SF.qsa("[data-ship-opt]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === el));
        });
        /* shipping changes the total, so the crypto quote has to move with it */
        refreshQuote().catch(function () { quote = null; }).then(function () {
          renderSummary(); renderFoot(); renderBagFoot();
        });
        return;
      }

      el = t.closest && t.closest("[data-rail]");
      if (el) {
        e.preventDefault();
        rail = el.getAttribute("data-rail");
        refreshQuote().catch(function () { quote = null; }).then(function () {
          renderPay(); renderFoot();
        });
        return;
      }

      if (t.closest && t.closest("[data-pay-cancel]")) {
        e.preventDefault(); cancelPayment(); return;
      }
    });

    d.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (d.querySelector("[data-modal]").classList.contains("is-open")) closeModal();
      else closeBag();
    });

    /* submit-on-enter inside the details pane */
    d.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      if (!e.target.closest || !e.target.closest('[data-pane="2"]')) return;
      e.preventDefault();
      next();
    });
  }

  /* ==================== boot ============================================ */
  function boot() {
    shell();
    bind();
    render();
    reserveTick();
    setInterval(reserveTick, 1000);
  }

  w.SFStore = {
    add: add, remove: remove, toggle: toggle, has: has, clear: clear,
    lines: lines, subtotal: subtotal, total: total,
    openBag: openBag, closeBag: closeBag, openModal: openModal,
    render: render, find: find
  };

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot);
  else boot();

})(window, document);
