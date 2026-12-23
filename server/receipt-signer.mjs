import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { receiptBytes } from "../buyer/agentcosign/receipt.js";

export function receiptSigner(stateDirectory) {
  const file = stateDirectory && join(stateDirectory, "receipt-ed25519.pem");
  let key;
  if (file && existsSync(file)) {
    key = createPrivateKey(readFileSync(file));
  } else {
    key = generateKeyPairSync("ed25519").privateKey;
    if (file) writeFileSync(file, key.export({format:"pem", type:"pkcs8"}), {flag:"wx", mode:0o600});
  }
  return signerFor(key);
}

/**
 * A signer whose key a host keeps itself: `saved` is the PEM it kept, `save` keeps a new one.
 */
export function keptSigner(saved, save) {
  const key = saved ? createPrivateKey(saved) : generateKeyPairSync("ed25519").privateKey;
  if (!saved) save(key.export({format:"pem", type:"pkcs8"}));
  return signerFor(key);
}

function signerFor(key) {
  const { kty, crv, x } = createPublicKey(key).export({format:"jwk"});
  return {
    publicKey: { kty, crv, x },
    signOrder(order) { return sign(null, receiptBytes(order), key).toString("base64"); },
  };
}
