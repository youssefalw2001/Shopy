#!/usr/bin/env node
/* ============================================================================
   verify-order.js — confirm an order was really paid, before you ship it
   ----------------------------------------------------------------------------
   The checkout screen runs in the buyer's browser, so it is not evidence.
   This is. It reuses the exact same validation code the storefront uses, but
   run by YOU, against the chain, from a machine the buyer does not control.

   USAGE
     node verify-order.js --ref <reference> --to <yourWallet> --amount <n> [--mint <mint>] [--rpc <url>]

   The reference, wallet, amount and mint for an order are stored with it. In
   the browser:
     JSON.parse(localStorage.getItem('sf_orders')).at(-1).payment

   EXAMPLES
     # a USDC order
     node verify-order.js --ref 9d7k… --to 7xKX… --amount 480 \
       --mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v

     # a SOL order
     node verify-order.js --ref 9d7k… --to 7xKX… --amount 4.7201

   EXIT CODES
     0  payment verified — safe to ship
     1  not verified — do NOT ship
   ========================================================================== */
"use strict";

function arg(name, fallback) {
  var i = process.argv.indexOf("--" + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

var reference = arg("ref");
var recipient = arg("to");
var amount    = arg("amount");
var mint      = arg("mint", null);
var rpc       = arg("rpc", process.env.SOLANA_RPC || "https://api.mainnet-beta.solana.com");

if (!reference || !recipient || !amount) {
  console.error("usage: node verify-order.js --ref <reference> --to <wallet> --amount <n> [--mint <mint>] [--rpc <url>]");
  process.exit(1);
}

globalThis.SF_CONFIG = { solana: { rpc: rpc, cluster: arg("cluster", "mainnet-beta") } };
var SFSol = require("./assets/solana.js");

if (!SFSol.isAddress(recipient)) {
  console.error("REJECT  --to is not a valid Solana address");
  process.exit(1);
}
if (!SFSol.isAddress(reference)) {
  console.error("REJECT  --ref is not a valid reference pubkey");
  process.exit(1);
}

var pad = function (s) { return String(s).padEnd(12); };

console.log("");
console.log("  reference " + reference);
console.log("  recipient " + recipient);
console.log("  expecting " + amount + (mint ? " (SPL " + mint.slice(0, 8) + "…)" : " SOL"));
console.log("  rpc       " + rpc);
console.log("");

SFSol.findPayment(reference)
  .then(function (sig) {
    if (!sig) {
      console.log("  RESULT    NO PAYMENT FOUND for this reference");
      console.log("            Nothing on chain references this order. Do not ship.");
      process.exit(1);
    }
    console.log("  " + pad("signature") + sig.signature);
    return SFSol.verify({
      signature: sig.signature,
      recipient: recipient,
      amount: Number(amount),
      splToken: mint,
      decimals: mint ? 6 : 9,
      reference: reference
    }).then(function (r) {
      console.log("  " + pad("received") + r.received);
      console.log("  " + pad("expected") + r.expected);
      console.log("  " + pad("slot") + (r.slot || "-"));
      console.log("  " + pad("explorer") + SFSol.explorer(sig.signature));
      console.log("");
      if (r.ok) {
        console.log("  VERIFIED  payment confirmed on chain — safe to ship");
        process.exit(0);
      }
      console.log("  REJECTED  " + r.reason + " — do NOT ship");
      process.exit(1);
    });
  })
  .catch(function (e) {
    console.error("  ERROR     " + e.message);
    console.error("            Could not reach the chain. This is not a pass — retry.");
    process.exit(1);
  });
