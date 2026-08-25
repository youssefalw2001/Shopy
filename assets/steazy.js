/* ============================================================================
   STEAZYFLOW — SHARED INTERACTION LAYER
   Vanilla JS. No dependencies. One rAF loop for all pointer-driven motion.
   ----------------------------------------------------------------------------
   Exposes a small global: window.SF
   ========================================================================== */
(function (w, d) {
  "use strict";

  var CFG    = w.SF_CONFIG || {};
  var root   = d.documentElement;
  var REDUCE = w.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var HOVER  = w.matchMedia("(hover:hover)").matches;

  /* ==================== utilities ======================================== */
  function qs(sel, ctx) { return (ctx || d).querySelector(sel); }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || d).querySelectorAll(sel)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function money(n) {
    var sym = CFG.symbol || "$";
    var whole = Math.round(n * 100) / 100;
    var str = whole % 1 === 0
      ? String(whole)
      : whole.toFixed(2);
    // thousands separators
    var parts = str.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return sym + parts.join(".");
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function byId(id) {
    var list = w.SF_CATALOG || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function url(p) { return "product.html?id=" + encodeURIComponent(p.id); }

  /* brand registry lookup — falls back to the house label */
  function brand(id) {
    var list = w.SF_BRANDS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id || "house", name: (w.SF_CONFIG && w.SF_CONFIG.house) || "House", city: "" };
  }

  /* ==================== garment silhouette markup ======================== */
  /* The garment "image" is forged from CSS clip-path + gradients.
     Zero image requests, infinitely scalable, themable per piece. */
  function cutHTML(p) {
    return '<div class="cut cut--' + esc(p.cut) + '"></div>';
  }

  function frameInner(p, opts) {
    opts = opts || {};
    var h = '<div class="card__view card__view--a"></div>' +
            '<div class="card__view card__view--b"></div>' +
            cutHTML(p);
    if (opts.tag !== false) {
      h += p.sold
        ? '<span class="card__tag card__tag--sold">Claimed</span>'
        : '<span class="card__tag' + (opts.live ? ' card__tag--live' : '') + '">' +
          esc(opts.live ? "Live" : p.code.replace(/[^0-9]/g, "")) + '</span>';
    }
    if (opts.track !== false) h += '<div class="card__track"><i></i></div>';
    return h;
  }

  /* full card, used by the landing rail and the shop gallery */
  function cardHTML(p, opts) {
    opts = opts || {};
    return '' +
      '<article class="card' + (p.sold ? " is-sold" : "") + '" data-scrub data-id="' + esc(p.id) + '"' +
        (opts.span ? ' data-span="' + esc(opts.span) + '"' : "") +
        ' data-cat="' + esc(p.cat) + '"' +
        ' style="--g1:' + esc(p.g1) + ';--g2:' + esc(p.g2) + '">' +
        '<a class="card__frame" href="' + url(p) + '" aria-label="' + esc(p.name) + ' — view piece">' +
          frameInner(p, opts) +
        '</a>' +
        '<div class="card__meta">' +
          '<span class="card__brand">' + esc(brand(p.brand).name) + '</span>' +
          '<h3><a href="' + url(p) + '">' + esc(p.name) + '</a></h3>' +
          '<span class="px">' + (p.sold ? "Claimed" : money(p.price)) + '</span>' +
          (p.sold
            ? '<span class="qt" aria-hidden="true">Qty 1/1 — Gone</span>'
            : '<button class="qt" type="button" data-add="' + esc(p.id) + '" ' +
              'aria-label="Reserve ' + esc(p.name) + ', one available">Qty <b>0</b>/1</button>') +
          '<span class="sz">' + esc(p.size) + '</span>' +
        '</div>' +
      '</article>';
  }

  /* ==================== 1. entrance ===================================== */
  function entrance() {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { d.body.classList.add("ready"); });
    });
  }

  /* ==================== 2. video placeholder fallback =================== */
  function video() {
    var v = qs("[data-bgv]");
    if (!v) return;

    var src = CFG.heroVideo;
    if (!src || (!src.webm && !src.mp4)) {
      /* nothing configured: the CSS gradient is the hero. No request, no 404. */
      d.body.classList.add("no-video");
      return;
    }

    [["webm", "video/webm"], ["mp4", "video/mp4"]].forEach(function (pair) {
      if (!src[pair[0]]) return;
      var s = d.createElement("source");
      s.src = src[pair[0]];
      s.type = pair[1];
      v.appendChild(s);
    });

    var kill = function () { d.body.classList.add("no-video"); };
    v.addEventListener("error", kill);
    v.load();
    // <source> errors do not bubble to <video>; probe state after a beat
    setTimeout(function () {
      if (v.networkState === 3 || v.readyState === 0) kill();
    }, 1800);

    var p = v.play();
    if (p && p.catch) p.catch(function () { /* autoplay blocked — gradient carries it */ });
  }

  /* ==================== 3. ambient glow + parallax ====================== */
  function ambient() {
    if (REDUCE || !HOVER) return;

    var tx = w.innerWidth * 0.5, ty = w.innerHeight * 0.4;
    var cx = tx, cy = ty, running = false;

    function loop() {
      cx += (tx - cx) * 0.09;
      cy += (ty - cy) * 0.09;
      root.style.setProperty("--mx", cx.toFixed(1) + "px");
      root.style.setProperty("--my", cy.toFixed(1) + "px");
      root.style.setProperty("--pmx", ((cx / w.innerWidth) * 2 - 1).toFixed(3));
      root.style.setProperty("--pmy", ((cy / w.innerHeight) * 2 - 1).toFixed(3));
      if (Math.abs(tx - cx) > 0.4 || Math.abs(ty - cy) > 0.4) requestAnimationFrame(loop);
      else running = false;
    }

    w.addEventListener("pointermove", function (e) {
      tx = e.clientX; ty = e.clientY;
      if (!running) { running = true; requestAnimationFrame(loop); }
    }, { passive: true });

    var g = qs(".glow");
    if (g) {
      d.addEventListener("pointerleave", function () { g.style.opacity = "0"; });
      d.addEventListener("pointerenter", function () { g.style.opacity = "1"; });
    }
  }

  /* ==================== 4. scrub-to-reveal ============================== */
  function scrub(ctx) {
    qsa("[data-scrub]", ctx).forEach(function (card) {
      if (card.__scrub) return;
      card.__scrub = true;
      var frame = qs(".card__frame", card) || card;
      var set = function (v) { card.style.setProperty("--scrub", v.toFixed(3)); };

      frame.addEventListener("pointermove", function (e) {
        var r = frame.getBoundingClientRect();
        set(clamp((e.clientX - r.left) / r.width, 0, 1));
      }, { passive: true });
      frame.addEventListener("pointerleave", function () { set(0); });
    });
  }

  /* ==================== 5. drag-to-scroll rails ========================= */
  function rails(ctx) {
    qsa(".rail", ctx).forEach(function (rail) {
      if (rail.__drag) return;
      rail.__drag = true;

      var down = false, startX = 0, startL = 0, moved = 0;

      rail.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "touch") return;   // native momentum on touch
        down = true; moved = 0;
        startX = e.clientX; startL = rail.scrollLeft;
        rail.classList.add("is-drag");
      });

      w.addEventListener("pointermove", function (e) {
        if (!down) return;
        var dx = e.clientX - startX;
        moved = Math.abs(dx);
        if (moved > 3) rail.scrollLeft = startL - dx;
      }, { passive: true });

      w.addEventListener("pointerup", function () {
        if (!down) return;
        down = false;
        rail.classList.remove("is-drag");
      });

      // swallow the click if the pointer travelled (drag, not tap)
      rail.addEventListener("click", function (e) {
        if (moved > 6) { e.preventDefault(); e.stopPropagation(); }
      }, true);
    });
  }

  /* ==================== 6. scroll-depth variable weight ================= */
  function variableType() {
    var lines = qsa("[data-wght]");
    if (!lines.length) return;
    var ticking = false;

    function weigh() {
      var vh = w.innerHeight;
      for (var i = 0; i < lines.length; i++) {
        var el = lines[i], r = el.getBoundingClientRect();
        if (r.bottom < -80 || r.top > vh + 80) continue;
        var p = clamp(1 - (r.top - vh * 0.18) / (vh * 0.82), 0, 1);
        el.style.setProperty("--wght", Math.round(180 + p * 700));
        el.style.letterSpacing = (-0.02 - p * 0.028).toFixed(4) + "em";
      }
      ticking = false;
    }

    w.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(weigh); }
    }, { passive: true });
    w.addEventListener("resize", weigh, { passive: true });
    weigh();
  }

  /* ==================== 7. scroll reveals =============================== */
  function reveals(ctx) {
    var items = qsa("[data-in]", ctx).filter(function (el) { return !el.__seen; });
    if (!items.length) return;

    if (!("IntersectionObserver" in w)) {
      items.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.06 });

    items.forEach(function (el) { el.__seen = true; io.observe(el); });
  }

  /* ==================== 8. drop countdown =============================== */
  function nextDrop() {
    var day  = typeof CFG.dropDay  === "number" ? CFG.dropDay  : 5;
    var hour = typeof CFG.dropHour === "number" ? CFG.dropHour : 20;
    var t = new Date();
    t.setHours(hour, 0, 0, 0);
    var delta = (day - t.getDay() + 7) % 7;
    if (delta === 0 && Date.now() > t.getTime()) delta = 7;
    t.setDate(t.getDate() + delta);
    return t.getTime();
  }

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function countdown() {
    var els = qsa("[data-countdown]");
    if (!els.length) return;
    var target = nextDrop();

    (function tick() {
      var ms = target - Date.now();
      var txt;
      if (ms <= 0) {
        txt = "LIVE NOW";
      } else {
        var s = Math.floor(ms / 1000);
        txt = pad(Math.floor(s / 86400)) + "d " +
              pad(Math.floor((s % 86400) / 3600)) + ":" +
              pad(Math.floor((s % 3600) / 60)) + ":" +
              pad(s % 60);
      }
      els.forEach(function (el) { el.textContent = txt; });
      if (ms > 0) setTimeout(tick, 1000);
    })();
  }

  /* ==================== 9. nav ========================================== */
  function nav() {
    var bar = qs(".nav");
    if (bar) {
      var onScroll = function () {
        bar.classList.toggle("is-stuck", w.scrollY > 16);
      };
      w.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    var burger = qs("[data-burger]");
    var sheet  = qs("[data-sheet]");
    if (burger && sheet) {
      burger.addEventListener("click", function () {
        var open = burger.getAttribute("aria-expanded") === "true";
        burger.setAttribute("aria-expanded", String(!open));
        sheet.classList.toggle("is-open", !open);
        d.body.classList.toggle("is-locked", !open);
      });
      qsa("a", sheet).forEach(function (a) {
        a.addEventListener("click", function () {
          burger.setAttribute("aria-expanded", "false");
          sheet.classList.remove("is-open");
          d.body.classList.remove("is-locked");
        });
      });
    }
  }

  /* ==================== 10. accordion =================================== */
  function accordion(ctx) {
    qsa(".acc-btn", ctx).forEach(function (btn) {
      if (btn.__acc) return;
      btn.__acc = true;
      var panel = btn.nextElementSibling;
      if (!panel) return;

      btn.addEventListener("click", function () {
        var open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", String(!open));
        panel.style.maxHeight = open ? "0px" : panel.scrollHeight + "px";
      });

      if (btn.getAttribute("aria-expanded") === "true") {
        panel.style.maxHeight = panel.scrollHeight + "px";
      }
    });
  }

  /* ==================== 11. toasts ====================================== */
  function toast(msg, kind) {
    var host = qs(".toasts");
    if (!host) {
      host = d.createElement("div");
      host.className = "toasts";
      host.setAttribute("aria-live", "polite");
      d.body.appendChild(host);
    }
    var t = d.createElement("div");
    t.className = "toast toast--" + (kind || "ok");
    t.innerHTML = (kind === "err" ? '<i>!</i>' : '<i class="tk"></i>') +
                  '<span>' + esc(msg) + '</span>';
    host.appendChild(t);

    setTimeout(function () {
      t.classList.add("is-out");
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 420);
    }, 2600);
  }

  /* ==================== 12. newsletter (local capture) ================== */
  function signup() {
    qsa("[data-signup]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var input = qs("input[type=email]", form);
        if (!input || !input.value || input.value.indexOf("@") < 0) {
          toast("Enter a valid email", "err");
          return;
        }
        try {
          var list = JSON.parse(localStorage.getItem("sf_list") || "[]");
          if (list.indexOf(input.value) < 0) list.push(input.value);
          localStorage.setItem("sf_list", JSON.stringify(list));
        } catch (err) { /* private mode */ }
        input.value = "";
        toast("You're on the list", "ok");
      });
    });
  }

  /* ==================== boot ============================================ */
  function boot() {
    entrance();
    video();
    ambient();
    scrub();
    rails();
    variableType();
    reveals();
    countdown();
    nav();
    accordion();
    signup();
  }

  /* re-run the delegated bits after injecting markup */
  function hydrate(ctx) {
    scrub(ctx);
    rails(ctx);
    reveals(ctx);
    accordion(ctx);
  }

  w.SF = {
    qs: qs, qsa: qsa, clamp: clamp, money: money, esc: esc,
    byId: byId, url: url, brand: brand,
    cardHTML: cardHTML, cutHTML: cutHTML, frameInner: frameInner,
    toast: toast, hydrate: hydrate,
    nextDrop: nextDrop, pad: pad,
    REDUCE: REDUCE, CFG: CFG
  };

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot);
  else boot();

})(window, document);
