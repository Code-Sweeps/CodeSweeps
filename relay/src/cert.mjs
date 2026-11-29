import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import selfsigned from "selfsigned";

/** Create a one-time self-signed cert in dir (default relay/certs). */
export function createCertFiles(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const attrs = [{ name: "commonName", value: "roomba-relay" }];
  const pems = selfsigned.generate(attrs, {
    days: 3650,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: true },
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
        ],
      },
    ],
  });
  const keyPath = path.join(dir, "key.pem");
  const certPath = path.join(dir, "cert.pem");
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  return { keyPath, certPath };
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  const dir = path.join(path.dirname(thisFile), "..", "certs");
  const { keyPath, certPath } = createCertFiles(dir);
  console.log(`wrote ${keyPath}`);
  console.log(`wrote ${certPath}`);
}
