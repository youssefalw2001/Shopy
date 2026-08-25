/* ============================================================================
   SFQR — minimal QR encoder, zero dependencies
   ----------------------------------------------------------------------------
   Exists so the Solana Pay checkout can render a scannable code without
   pulling a QR library (or leaking order data to a third-party QR image API).

   Scope, deliberately narrow:
     · Byte mode only (UTF-8) — Solana Pay URLs are mixed-case + punctuation,
       so alphanumeric mode is not usable anyway
     · Error correction level M (~15% recovery) — the right trade for a code
       displayed on a screen and scanned from a phone
     · Versions 1–15 (up to 415 bytes). A Solana Pay URL with a reference,
       label, message and memo runs ~200–300 bytes, so this is ample headroom.

   Public API
     SFQR.matrix(text)          -> { size, modules }   modules[row][col] = 0|1
     SFQR.svg(text, opts)       -> SVG string
     SFQR.selfCheck()           -> throws if the spec tables are inconsistent

   ISO/IEC 18004 is the governing spec; the tables below are transcribed from
   it and cross-validated arithmetically by selfCheck().
   ========================================================================== */
(function (w) {
  "use strict";

  /* ---- per-version error-correction structure, level M ------------------
     [ ecCodewordsPerBlock, group1Blocks, group1DataCodewords,
                            group2Blocks, group2DataCodewords ]              */
  var EC_M = {
    1:  [10, 1, 16, 0, 0],
    2:  [16, 1, 28, 0, 0],
    3:  [26, 1, 44, 0, 0],
    4:  [18, 2, 32, 0, 0],
    5:  [24, 2, 43, 0, 0],
    6:  [16, 4, 27, 0, 0],
    7:  [18, 4, 31, 0, 0],
    8:  [22, 2, 38, 2, 39],
    9:  [22, 3, 36, 2, 37],
    10: [26, 4, 43, 1, 44],
    11: [30, 1, 50, 4, 51],
    12: [22, 6, 36, 2, 37],
    13: [22, 8, 37, 1, 38],
    14: [24, 4, 40, 5, 41],
    15: [24, 5, 41, 5, 42]
  };

  /* total codewords (data + EC) per version, all EC levels */
  var TOTAL = {
    1: 26, 2: 44, 3: 70, 4: 100, 5: 134, 6: 172, 7: 196, 8: 242,
    9: 292, 10: 346, 11: 404, 12: 466, 13: 532, 14: 581, 15: 655
  };

  /* alignment pattern centre coordinates */
  var ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
    11: [6, 30, 54], 12: [6, 32, 58], 13: [6, 34, 62],
    14: [6, 26, 46, 66], 15: [6, 26, 48, 70]
  };

  /* leftover bits after the last full codeword */
  var REMAINDER = {
    1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0,
    10: 0, 11: 0, 12: 0, 13: 0, 14: 3, 15: 3
  };

  var MAX_VERSION = 15;
  var ECL_BITS_M = 0;               /* level M is 0b00 in format info */

  /* ================= GF(256), primitive polynomial 0x11D ================= */
  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gmul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  /* generator polynomial of degree n, coefficients highest-degree first */
  function genPoly(n) {
    var g = [1];
    for (var i = 0; i < n; i++) {
      var next = new Array(g.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];                        /* multiply by x */
        next[j + 1] ^= gmul(g[j], EXP[i]);      /* multiply by alpha^i */
      }
      g = next;
    }
    return g;
  }

  /* Reed-Solomon remainder: polynomial long division over GF(256) */
  function ecc(data, n) {
    var g = genPoly(n);
    var res = data.slice();
    for (var p = 0; p < n; p++) res.push(0);
    for (var i = 0; i < data.length; i++) {
      var lead = res[i];
      if (!lead) continue;
      for (var j = 0; j < g.length; j++) res[i + j] ^= gmul(g[j], lead);
    }
    return res.slice(data.length);
  }

  /* ============================ bit buffer =============================== */
  function Bits() { this.bits = []; }
  Bits.prototype.push = function (val, len) {
    for (var i = len - 1; i >= 0; i--) this.bits.push((val >>> i) & 1);
  };
  Bits.prototype.len = function () { return this.bits.length; };

  /* ========================= data encoding =============================== */
  function utf8(text) {
    if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(text));
    var out = [], s = unescape(encodeURIComponent(text));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xFF);
    return out;
  }

  function dataCodewords(version) {
    var t = EC_M[version];
    return t[1] * t[2] + t[3] * t[4];
  }

  function countBits(version) { return version <= 9 ? 8 : 16; }

  /* usable payload, after the 4 mode bits and the 16-bit length header */
  function maxBytes() {
    return Math.floor((dataCodewords(MAX_VERSION) * 8 - 4 - countBits(MAX_VERSION)) / 8);
  }

  function pickVersion(byteLen) {
    for (var v = 1; v <= MAX_VERSION; v++) {
      var need = 4 + countBits(v) + byteLen * 8;
      if (dataCodewords(v) * 8 >= need) return v;
    }
    throw new Error("SFQR: payload too long — " + byteLen + " bytes, max " +
                    maxBytes() + " at level M v" + MAX_VERSION);
  }

  function buildCodewords(bytes, version) {
    var cap = dataCodewords(version);
    var b = new Bits();
    b.push(0b0100, 4);                       /* byte mode */
    b.push(bytes.length, countBits(version));
    for (var i = 0; i < bytes.length; i++) b.push(bytes[i], 8);

    /* terminator, then pad to a byte boundary */
    var slack = cap * 8 - b.len();
    b.push(0, Math.min(4, slack));
    while (b.len() % 8 !== 0) b.push(0, 1);

    /* pad codewords alternate 0xEC / 0x11 */
    var pad = [0xEC, 0x11], p = 0;
    while (b.len() < cap * 8) { b.push(pad[p % 2], 8); p++; }

    var words = [];
    for (var k = 0; k < b.bits.length; k += 8) {
      var byteVal = 0;
      for (var j = 0; j < 8; j++) byteVal = (byteVal << 1) | b.bits[k + j];
      words.push(byteVal);
    }
    return words;
  }

  /* split into blocks, compute EC, then interleave both groups */
  function interleave(words, version) {
    var t = EC_M[version];
    var ecPer = t[0], g1n = t[1], g1d = t[2], g2n = t[3], g2d = t[4];

    var blocks = [], ecBlocks = [], at = 0, i;
    for (i = 0; i < g1n; i++) { blocks.push(words.slice(at, at + g1d)); at += g1d; }
    for (i = 0; i < g2n; i++) { blocks.push(words.slice(at, at + g2d)); at += g2d; }
    for (i = 0; i < blocks.length; i++) ecBlocks.push(ecc(blocks[i], ecPer));

    var out = [], maxData = Math.max(g1d, g2d), c;
    for (c = 0; c < maxData; c++) {
      for (i = 0; i < blocks.length; i++) if (c < blocks[i].length) out.push(blocks[i][c]);
    }
    for (c = 0; c < ecPer; c++) {
      for (i = 0; i < ecBlocks.length; i++) out.push(ecBlocks[i][c]);
    }
    return out;
  }

  /* ======================== matrix construction ========================== */
  function blank(size) {
    var m = [], r, c;
    for (r = 0; r < size; r++) {
      m[r] = [];
      for (c = 0; c < size; c++) m[r][c] = 0;
    }
    return m;
  }

  function placeFunctions(mod, res, version) {
    var size = mod.length, i, j;

    function set(r, c, v) { mod[r][c] = v; res[r][c] = 1; }

    /* finder patterns + separators, at the three corners */
    var corners = [[0, 0], [0, size - 7], [size - 7, 0]];
    corners.forEach(function (p) {
      for (i = -1; i <= 7; i++) {
        for (j = -1; j <= 7; j++) {
          var r = p[0] + i, c = p[1] + j;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          var onRing = (i === 0 || i === 6 || j === 0 || j === 6);
          var inCore = (i >= 2 && i <= 4 && j >= 2 && j <= 4);
          var inside = (i >= 0 && i <= 6 && j >= 0 && j <= 6);
          set(r, c, inside && (onRing || inCore) ? 1 : 0);
        }
      }
    });

    /* timing patterns */
    for (i = 8; i < size - 8; i++) {
      set(6, i, i % 2 === 0 ? 1 : 0);
      set(i, 6, i % 2 === 0 ? 1 : 0);
    }

    /* Alignment patterns sit at every pairing of the coordinate list, minus the
       three that would land on a finder. They DO legitimately overlap the
       timing lines, and the module values coincide there by design — so the
       skip must test for finder collisions specifically, not "already
       reserved", or the patterns on row/column 6 get dropped. */
    var ac = ALIGN[version], last = ac.length - 1;
    for (var a = 0; a <= last; a++) {
      for (var b2 = 0; b2 <= last; b2++) {
        var onFinder = (a === 0 && b2 === 0) ||
                       (a === 0 && b2 === last) ||
                       (a === last && b2 === 0);
        if (onFinder) continue;
        var cr = ac[a], cc = ac[b2];
        for (i = -2; i <= 2; i++) {
          for (j = -2; j <= 2; j++) {
            var ring = Math.max(Math.abs(i), Math.abs(j));
            set(cr + i, cc + j, ring === 1 ? 0 : 1);
          }
        }
      }
    }

    /* reserve the format areas (values written later) */
    for (i = 0; i <= 8; i++) {
      if (!res[8][i]) { mod[8][i] = 0; res[8][i] = 1; }
      if (!res[i][8]) { mod[i][8] = 0; res[i][8] = 1; }
    }
    for (i = 0; i < 8; i++) {
      if (!res[8][size - 1 - i]) { mod[8][size - 1 - i] = 0; res[8][size - 1 - i] = 1; }
      if (!res[size - 1 - i][8]) { mod[size - 1 - i][8] = 0; res[size - 1 - i][8] = 1; }
    }

    /* the always-dark module */
    set(size - 8, 8, 1);

    /* version information, versions 7 and up */
    if (version >= 7) {
      var vi = versionBits(version);
      for (var k = 0; k < 18; k++) {
        var bit = (vi >>> k) & 1;
        var x = Math.floor(k / 3), y = k % 3;
        set(size - 11 + y, x, bit);
        set(x, size - 11 + y, bit);
      }
    }
  }

  function versionBits(version) {
    var d = version << 12, rem = d;
    for (var i = 0; i < 6; i++) {
      if (rem & (1 << (17 - i))) rem ^= 0x1F25 << (5 - i);
    }
    return d | (rem & 0xFFF);
  }

  function formatBits(mask) {
    var d = (ECL_BITS_M << 3) | mask;
    var rem = d << 10;
    for (var i = 0; i < 5; i++) {
      if (rem & (1 << (14 - i))) rem ^= 0x537 << (4 - i);
    }
    return ((d << 10) | (rem & 0x3FF)) ^ 0x5412;
  }

  function placeFormat(mod, size, mask) {
    var f = formatBits(mask), k, bit;

    /* copy 1: down the left of the top-left finder, then across */
    for (k = 0; k <= 5; k++) mod[k][8] = (f >>> k) & 1;
    mod[7][8] = (f >>> 6) & 1;
    mod[8][8] = (f >>> 7) & 1;
    mod[8][7] = (f >>> 8) & 1;
    for (k = 9; k <= 14; k++) mod[8][14 - k] = (f >>> k) & 1;

    /* Copy 2 continues the same most-significant-first sequence as copy 1:
       up the bottom-left strip takes bits 14..8, then the top-right strip
       takes bits 7..0. Getting this order backwards still produces a
       plausible-looking symbol that no scanner can read. */
    for (k = 0; k <= 6; k++) mod[size - 1 - k][8] = (f >>> (14 - k)) & 1;
    for (k = 0; k <= 7; k++) mod[8][size - 8 + k] = (f >>> (7 - k)) & 1;
  }

  /* zig-zag the payload in, two columns at a time, right to left */
  function placeData(mod, res, words, version) {
    var size = mod.length;
    var bits = [];
    for (var i = 0; i < words.length; i++) {
      for (var b = 7; b >= 0; b--) bits.push((words[i] >>> b) & 1);
    }
    for (var rz = 0; rz < REMAINDER[version]; rz++) bits.push(0);

    var bi = 0, col = size - 1, up = true;
    while (col > 0) {
      if (col === 6) col = 5;                 /* the timing column is not data */
      for (var v = 0; v < size; v++) {
        var r = up ? (size - 1 - v) : v;
        for (var d = 0; d < 2; d++) {
          var c = col - d;
          if (res[r][c]) continue;
          mod[r][c] = bi < bits.length ? bits[bi++] : 0;
        }
      }
      up = !up;
      col -= 2;
    }
    return bi;
  }

  var MASKS = [
    function (r, c) { return (r + c) % 2 === 0; },
    function (r) { return r % 2 === 0; },
    function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; },
    function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return ((r * c) % 2) + ((r * c) % 3) === 0; },
    function (r, c) { return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; },
    function (r, c) { return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; }
  ];

  function applyMask(mod, res, mask) {
    var size = mod.length, fn = MASKS[mask];
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (!res[r][c] && fn(r, c)) mod[r][c] ^= 1;
      }
    }
  }

  /* the four penalty rules, used to pick the least-ugly mask */
  function penalty(mod) {
    var size = mod.length, score = 0, r, c, i;

    function runScore(run) { return run >= 5 ? 3 + (run - 5) : 0; }

    /* rule 1: runs of five or more same-coloured modules */
    for (r = 0; r < size; r++) {
      var run = 1;
      for (c = 1; c < size; c++) {
        if (mod[r][c] === mod[r][c - 1]) run++;
        else { score += runScore(run); run = 1; }
      }
      score += runScore(run);
    }
    for (c = 0; c < size; c++) {
      var runv = 1;
      for (r = 1; r < size; r++) {
        if (mod[r][c] === mod[r - 1][c]) runv++;
        else { score += runScore(runv); runv = 1; }
      }
      score += runScore(runv);
    }

    /* rule 2: 2x2 blocks of one colour */
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var v = mod[r][c];
        if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
      }
    }

    /* rule 3: finder-lookalike 1:1:3:1:1 with four light modules beside it */
    var PAT = [1, 0, 1, 1, 1, 0, 1];
    function hasPat(get, at, len) {
      for (i = 0; i < 7; i++) if (get(at + i) !== PAT[i]) return false;
      var before = true, after = true;
      for (i = 1; i <= 4; i++) { if (at - i < 0 || get(at - i) !== 0) { before = false; break; } }
      for (i = 0; i < 4; i++) { if (at + 7 + i >= len || get(at + 7 + i) !== 0) { after = false; break; } }
      return before || after;
    }
    for (r = 0; r < size; r++) {
      for (c = 0; c + 7 <= size; c++) {
        if (hasPat(function (x) { return mod[r][x]; }, c, size)) score += 40;
      }
    }
    for (c = 0; c < size; c++) {
      for (r = 0; r + 7 <= size; r++) {
        if (hasPat(function (x) { return mod[x][c]; }, r, size)) score += 40;
      }
    }

    /* rule 4: drift away from a 50/50 dark ratio */
    var dark = 0;
    for (r = 0; r < size; r++) for (c = 0; c < size; c++) dark += mod[r][c];
    var pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;

    return score;
  }

  /* ============================== public ================================= */
  function matrix(text) {
    var bytes = utf8(String(text));
    var version = pickVersion(bytes.length);
    var words = interleave(buildCodewords(bytes, version), version);
    var size = 17 + version * 4;

    var best = null;
    for (var mask = 0; mask < 8; mask++) {
      var mod = blank(size), res = blank(size);
      placeFunctions(mod, res, version);
      placeData(mod, res, words, version);
      applyMask(mod, res, mask);
      placeFormat(mod, size, mask);
      var p = penalty(mod);
      if (!best || p < best.p) best = { p: p, mod: mod, mask: mask };
    }
    return { size: size, version: version, mask: best.mask, modules: best.mod };
  }

  function svg(text, opts) {
    opts = opts || {};
    var quiet = opts.quiet == null ? 4 : opts.quiet;      /* spec minimum is 4 */
    var dark = opts.dark || "#0A0A0C";
    var light = opts.light || "#FFFFFF";
    var radius = opts.radius == null ? 0 : opts.radius;

    var q = matrix(text);
    var dim = q.size + quiet * 2;
    var path = "";
    for (var r = 0; r < q.size; r++) {
      for (var c = 0; c < q.size; c++) {
        if (q.modules[r][c]) path += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" ' +
           'shape-rendering="crispEdges" role="img" aria-label="Solana Pay QR code">' +
           '<rect width="' + dim + '" height="' + dim + '" fill="' + light + '"' +
           (radius ? ' rx="' + radius + '"' : '') + '/>' +
           '<path d="' + path + '" fill="' + dark + '"/></svg>';
  }

  /* Validates the transcribed spec tables against each other. Cheap insurance
     against a typo in a capacity table silently corrupting every code. */
  function selfCheck() {
    var errs = [];
    for (var v = 1; v <= MAX_VERSION; v++) {
      var t = EC_M[v];
      var blocks = t[1] + t[3];
      var data = t[1] * t[2] + t[3] * t[4];
      var ecTotal = blocks * t[0];
      if (data + ecTotal !== TOTAL[v]) {
        errs.push("v" + v + ": data " + data + " + ec " + ecTotal + " = " +
                  (data + ecTotal) + ", expected total " + TOTAL[v]);
      }
      /* the number of free (data) modules must match the codeword budget */
      var size = 17 + v * 4;
      var mod = blank(size), res = blank(size);
      placeFunctions(mod, res, v);
      var free = 0;
      for (var r = 0; r < size; r++) for (var c = 0; c < size; c++) if (!res[r][c]) free++;
      if (free !== TOTAL[v] * 8 + REMAINDER[v]) {
        errs.push("v" + v + ": " + free + " free modules, expected " +
                  (TOTAL[v] * 8 + REMAINDER[v]));
      }
    }
    if (errs.length) throw new Error("SFQR selfCheck failed:\n  " + errs.join("\n  "));
    return true;
  }

  w.SFQR = {
    matrix: matrix,
    svg: svg,
    selfCheck: selfCheck,
    capacity: maxBytes,
    /* exposed for the test suite: lets a harness compare stage by stage */
    _internals: {
      pickVersion: pickVersion,
      dataCodewords: dataCodewords,
      buildCodewords: buildCodewords,
      interleave: interleave,
      ecc: ecc,
      genPoly: genPoly,
      formatBits: formatBits,
      utf8: utf8,
      EC_M: EC_M
    }
  };

})(typeof window !== "undefined" ? window : globalThis);

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.SFQR;
