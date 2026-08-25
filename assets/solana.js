/* ============================================================================
   SFSOL — Solana Pay engine
   ----------------------------------------------------------------------------
   Builds Solana Pay transfer requests, watches the chain for the matching
   payment, and validates that the correct amount actually landed.

   WHY NO @solana/web3.js
     The wallet builds, signs and submits the transaction. We only ever need to
     (a) encode a URL, and (b) read the chain. That needs base58 and JSON-RPC —
     not 200KB of transaction-construction machinery. It also means every
     wallet works (Phantom, Solflare, Backpack, Glow) with no adapter shims.

   ── THE TRUST BOUNDARY — READ THIS ──────────────────────────────────────────
   Verification here runs in the BUYER'S browser, so the buyer controls it.
   A determined buyer can fake the UI's "confirmed" state. What they cannot
   fake is the chain.

   So this module's job is not to authorise shipping. Its job is to produce a
   tamper-evident receipt — a reference pubkey and a transaction signature —
   that YOU verify independently before a garment leaves the building.
   `SFSol.verify()` is the same check you should run server-side or by hand.
   See README "Before you ship".
   ========================================================================== */
(function (w) {
  "use strict";

  var LAMPORTS_PER_SOL = 1000000000;
  var SOL_MINT = "So11111111111111111111111111111111111111112";

  function cfg() {
    return (w.SF_CONFIG && w.SF_CONFIG.solana) || {};
  }

  /* ============================== base58 ================================= */
  var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  var B58MAP = (function () {
    var m = {};
    for (var i = 0; i < B58.length; i++) m[B58.charAt(i)] = i;
    return m;
  })();

  function b58encode(bytes) {
    if (!bytes.length) return "";
    var digits = [], i, j, carry;
    for (i = 0; i < bytes.length; i++) {
      carry = bytes[i];
      for (j = 0; j < digits.length; j++) {
        carry += digits[j] << 8;
        digits[j] = carry % 58;
        carry = (carry / 58) | 0;
      }
      while (carry > 0) {
        digits.push(carry % 58);
        carry = (carry / 58) | 0;
      }
    }
    var out = "";
    for (i = 0; i < bytes.length && bytes[i] === 0; i++) out += B58.charAt(0);
    for (j = digits.length - 1; j >= 0; j--) out += B58.charAt(digits[j]);
    return out;
  }

  function b58decode(str) {
    if (!str) return [];
    var bytes = [], i, j, carry, c;
    for (i = 0; i < str.length; i++) {
      c = B58MAP[str.charAt(i)];
      if (c === undefined) throw new Error("base58: invalid character '" + str.charAt(i) + "'");
      carry = c;
      for (j = 0; j < bytes.length; j++) {
        carry += bytes[j] * 58;
        bytes[j] = carry & 0xFF;
        carry >>= 8;
      }
      while (carry > 0) {
        bytes.push(carry & 0xFF);
        carry >>= 8;
      }
    }
    for (i = 0; i < str.length && str.charAt(i) === B58.charAt(0); i++) bytes.push(0);
    return bytes.reverse();
  }

  /* A Solana address is a 32-byte ed25519 public key, base58 encoded. */
  function isAddress(str) {
    if (typeof str !== "string" || str.length < 32 || str.length > 44) return false;
    try { return b58decode(str).length === 32; }
    catch (e) { return false; }
  }

  /* ============================ reference ================================
     A Solana Pay reference is just a 32-byte pubkey included as a read-only
     account, so the transaction becomes findable by it. It needs no private
     key, so we never generate or hold one — 32 random bytes is the whole job. */
  function newReference() {
    var b = new Uint8Array(32);
    (w.crypto || w.msCrypto).getRandomValues(b);
    return b58encode(Array.from(b));
  }

  /* ============================== amounts ================================ */
  function fmtAmount(n, decimals) {
    var s = Number(n).toFixed(decimals);
    if (s.indexOf(".") > -1) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return s;
  }

  /* Round SOL UP to the token's precision. Rounding down would let a payment
     land a hair short of the quote and fail validation. */
  function usdToSol(usd, rate, decimals) {
    if (!rate || rate <= 0) throw new Error("SFSol: no SOL/USD rate available");
    var p = Math.pow(10, decimals == null ? 6 : decimals);
    return Math.ceil((usd / rate) * p) / p;
  }

  /* ============================ payment URL ============================== */
  function payUrl(o) {
    if (!isAddress(o.recipient)) throw new Error("SFSol: recipient is not a valid Solana address");
    var q = [];
    if (o.amount != null) q.push("amount=" + encodeURIComponent(String(o.amount)));
    if (o.splToken) {
      if (!isAddress(o.splToken)) throw new Error("SFSol: spl-token mint is not a valid address");
      q.push("spl-token=" + encodeURIComponent(o.splToken));
    }
    if (o.reference) q.push("reference=" + encodeURIComponent(o.reference));
    if (o.label) q.push("label=" + encodeURIComponent(o.label));
    if (o.message) q.push("message=" + encodeURIComponent(o.message));
    if (o.memo) q.push("memo=" + encodeURIComponent(o.memo));
    return "solana:" + o.recipient + (q.length ? "?" + q.join("&") : "");
  }

  /* ============================== JSON-RPC =============================== */
  var rpcId = 0;

  function rpc(method, params) {
    var url = cfg().rpc || "https://api.mainnet-beta.solana.com";
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: method, params: params || [] })
    }).then(function (r) {
      if (!r.ok) throw new Error("RPC HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      if (j.error) throw new Error("RPC " + method + ": " + (j.error.message || JSON.stringify(j.error)));
      return j.result;
    });
  }

  /* ===================== find the payment by reference ==================== */
  function findPayment(reference) {
    return rpc("getSignaturesForAddress", [reference, { limit: 10 }])
      .then(function (sigs) {
        if (!sigs || !sigs.length) return null;
        /* oldest first: the payment is the first transaction to touch this key */
        var ordered = sigs.slice().reverse();
        for (var i = 0; i < ordered.length; i++) {
          if (!ordered[i].err) return ordered[i];
        }
        return null;
      });
  }

  /* ===================== validate what actually landed ===================
     Returns { ok, reason, received, expected } — never throws for a mismatch,
     because "wrong amount" is a normal outcome that the UI must explain. */
  function verify(o) {
    var decimals = o.splToken ? (o.decimals == null ? 6 : o.decimals) : 9;
    var expected = Number(o.amount);
    var epsilon = Math.pow(10, -decimals) * 1.5;   /* absorb float wobble only */

    return rpc("getTransaction", [o.signature, {
      encoding: "jsonParsed",
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0
    }]).then(function (tx) {
      if (!tx) return { ok: false, reason: "not-found" };
      if (tx.meta && tx.meta.err) return { ok: false, reason: "transaction-failed" };

      var received = 0;

      if (o.splToken) {
        /* SPL: diff the recipient's token balance for this exact mint */
        var post = (tx.meta && tx.meta.postTokenBalances) || [];
        var pre = (tx.meta && tx.meta.preTokenBalances) || [];
        var match = function (b) { return b.owner === o.recipient && b.mint === o.splToken; };
        var pv = 0, qv = 0, i;
        for (i = 0; i < post.length; i++) {
          if (match(post[i])) pv += Number(post[i].uiTokenAmount.uiAmountString || 0);
        }
        for (i = 0; i < pre.length; i++) {
          if (match(pre[i])) qv += Number(pre[i].uiTokenAmount.uiAmountString || 0);
        }
        if (!post.some(match)) {
          return { ok: false, reason: "no-token-transfer-to-recipient", expected: expected, received: 0 };
        }
        received = pv - qv;
      } else {
        /* native SOL: diff the recipient's lamport balance */
        var keys = ((tx.transaction && tx.transaction.message &&
                     tx.transaction.message.accountKeys) || []).map(function (k) {
          return typeof k === "string" ? k : k.pubkey;
        });
        var idx = keys.indexOf(o.recipient);
        if (idx < 0) {
          return { ok: false, reason: "recipient-not-in-transaction", expected: expected, received: 0 };
        }
        var preB = (tx.meta && tx.meta.preBalances) || [];
        var postB = (tx.meta && tx.meta.postBalances) || [];
        received = ((postB[idx] || 0) - (preB[idx] || 0)) / LAMPORTS_PER_SOL;
      }

      if (o.reference) {
        /* the reference must genuinely be in this transaction */
        var allKeys = ((tx.transaction && tx.transaction.message &&
                        tx.transaction.message.accountKeys) || []).map(function (k) {
          return typeof k === "string" ? k : k.pubkey;
        });
        if (allKeys.indexOf(o.reference) < 0) {
          return { ok: false, reason: "reference-missing", expected: expected, received: received };
        }
      }

      if (received + epsilon < expected) {
        return { ok: false, reason: "underpaid", expected: expected, received: received };
      }

      return {
        ok: true,
        reason: "confirmed",
        expected: expected,
        received: received,
        slot: tx.slot,
        blockTime: tx.blockTime
      };
    });
  }

  /* ========================= watch for payment ===========================
     Polls until the reference shows up, then validates it. Resolves with the
     verification result. Cancellable, and bounded by a timeout so a walked-away
     customer does not leave a poll running forever. */
  function watch(o) {
    var c = cfg();
    var every = o.pollMs || c.pollMs || 2500;
    var limit = o.timeoutMs || c.timeoutMs || 15 * 60 * 1000;
    var started = Date.now();
    var stopped = false;
    var timer = null;

    var promise = new Promise(function (resolve, reject) {
      function tick() {
        if (stopped) return;
        if (Date.now() - started > limit) {
          reject(new Error("timeout"));
          return;
        }
        findPayment(o.reference).then(function (sig) {
          if (stopped) return;
          if (!sig) {
            if (o.onTick) o.onTick({ state: "waiting", elapsed: Date.now() - started });
            timer = setTimeout(tick, every);
            return;
          }
          if (o.onTick) o.onTick({ state: "found", signature: sig.signature });
          return verify({
            signature: sig.signature,
            recipient: o.recipient,
            amount: o.amount,
            splToken: o.splToken,
            decimals: o.decimals,
            reference: o.reference
          }).then(function (res) {
            if (stopped) return;
            res.signature = sig.signature;
            if (res.ok) resolve(res);
            else reject(Object.assign(new Error(res.reason), { result: res }));
          });
        }).catch(function (err) {
          if (stopped) return;
          /* transient RPC failures should not kill the checkout — keep polling */
          if (o.onTick) o.onTick({ state: "rpc-error", error: err.message });
          timer = setTimeout(tick, every);
        });
      }
      tick();
    });

    return {
      promise: promise,
      cancel: function () {
        stopped = true;
        if (timer) clearTimeout(timer);
      }
    };
  }

  /* ============================== SOL price ==============================
     Only needed when charging in SOL. USDC needs no oracle, which is one of
     several reasons it is the better default for apparel. */
  var rateCache = { value: 0, at: 0 };

  function solUsd(force) {
    var c = cfg();
    var ttl = c.rateTtlMs || 60000;
    if (!force && rateCache.value && (Date.now() - rateCache.at) < ttl) {
      return Promise.resolve(rateCache.value);
    }

    var sources = [
      {
        url: "https://lite-api.jup.ag/price/v3?ids=" + SOL_MINT,
        pick: function (j) { return j && j[SOL_MINT] && Number(j[SOL_MINT].usdPrice); }
      },
      {
        url: "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
        pick: function (j) { return j && j.solana && Number(j.solana.usd); }
      }
    ];

    var chain = Promise.reject();
    sources.forEach(function (s) {
      chain = chain.catch(function () {
        return fetch(s.url, { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var v = s.pick(j);
            if (!v || !isFinite(v) || v <= 0) throw new Error("bad rate");
            return v;
          });
      });
    });

    return chain.then(function (v) {
      rateCache = { value: v, at: Date.now() };
      return v;
    }).catch(function () {
      /* Both feeds unreachable. A hardcoded fallback is only safe because the
         operator sets it knowingly; without one we must refuse to quote rather
         than guess at a price. */
      if (c.solUsdFallback) {
        rateCache = { value: c.solUsdFallback, at: Date.now() };
        return c.solUsdFallback;
      }
      throw new Error("no-rate");
    });
  }

  /* ============================== explorer =============================== */
  function explorer(signature) {
    var c = cfg();
    var q = (c.cluster && c.cluster !== "mainnet-beta") ? "?cluster=" + c.cluster : "";
    return "https://solscan.io/tx/" + signature + q;
  }

  function accountUrl(address) {
    var c = cfg();
    var q = (c.cluster && c.cluster !== "mainnet-beta") ? "?cluster=" + c.cluster : "";
    return "https://solscan.io/account/" + address + q;
  }

  /* ---- is the store actually configured to take money? ---- */
  function ready() {
    var c = cfg();
    if (!c.recipient) return { ok: false, reason: "no-wallet" };
    if (!isAddress(c.recipient)) return { ok: false, reason: "bad-wallet" };
    if (c.recipient === DEMO_WALLET) return { ok: false, reason: "demo-wallet" };
    return { ok: true };
  }

  /* An obviously-fake placeholder, so an unconfigured store cannot silently
     take real money to an address the operator does not control. */
  var DEMO_WALLET = "11111111111111111111111111111111";

  w.SFSol = {
    base58: { encode: b58encode, decode: b58decode },
    isAddress: isAddress,
    newReference: newReference,
    payUrl: payUrl,
    fmtAmount: fmtAmount,
    usdToSol: usdToSol,
    rpc: rpc,
    findPayment: findPayment,
    verify: verify,
    watch: watch,
    solUsd: solUsd,
    explorer: explorer,
    accountUrl: accountUrl,
    ready: ready,
    DEMO_WALLET: DEMO_WALLET,
    SOL_MINT: SOL_MINT,
    LAMPORTS_PER_SOL: LAMPORTS_PER_SOL
  };

})(typeof window !== "undefined" ? window : globalThis);

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.SFSol;
