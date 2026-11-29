import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { isValidFrame, shouldDropForTab } from "../src/frame.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const tinyJpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//Z",
  "base64",
);

function frameMsg(seq = 1) {
  return JSON.stringify({
    type: "frame",
    seq,
    t: 10,
    w: 224,
    h: 224,
    jpeg: tinyJpeg.toString("base64"),
  });
}

describe("isValidFrame", () => {
  it("accepts a well-formed envelope", () => {
    assert.equal(isValidFrame(JSON.parse(frameMsg())), true);
  });

  it("rejects wrong size or missing jpeg", () => {
    assert.equal(isValidFrame({ type: "frame", seq: 1, t: 1, w: 100, h: 224, jpeg: "x" }), false);
    assert.equal(isValidFrame({ type: "frame", seq: 1, t: 1, w: 224, h: 224 }), false);
  });
});

describe("relay server", () => {
  let certDir;
  let child;
  let baseHttp;
  let baseWss;

  before(async () => {
    certDir = fs.mkdtempSync(path.join(os.tmpdir(), "roomba-relay-"));
    const { createCertFiles } = await import("../src/cert.mjs");
    createCertFiles(certDir);

    // Minimal static tree the relay can serve
    const dist = path.join(certDir, "dist");
    fs.mkdirSync(path.join(dist, "capture"), { recursive: true });
    fs.writeFileSync(path.join(dist, "index.html"), "<html>app</html>");
    fs.writeFileSync(path.join(dist, "capture", "index.html"), "<html>cap</html>");

    const env = {
      ...process.env,
      RELAY_CERT_DIR: certDir,
      RELAY_WEB_ROOT: dist,
      RELAY_HTTP_PORT: "18080",
      RELAY_HTTPS_PORT: "18443",
    };
    child = spawn(process.execPath, [path.join(root, "src", "server.mjs")], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    baseHttp = "http://127.0.0.1:18080";
    baseWss = "wss://127.0.0.1:18443";

    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("relay start timeout")), 8000);
      child.stdout.on("data", (buf) => {
        if (String(buf).includes("ready")) {
          clearTimeout(t);
          resolve();
        }
      });
      child.stderr.on("data", (buf) => process.stderr.write(buf));
      child.on("exit", (code) => {
        clearTimeout(t);
        reject(new Error(`relay exited ${code}`));
      });
    });
  });

  after(() => {
    if (child && !child.killed) child.kill("SIGTERM");
    fs.rmSync(certDir, { recursive: true, force: true });
  });

  it("forwards phone frames to the tab without writing camera files", async () => {
    const before = walkFiles(certDir);
    const agent = new https.Agent({ rejectUnauthorized: false });

    const tab = await openWs(`${baseHttp.replace("http", "ws")}/frames`);
    const got = onceMessage(tab);

    const phone = await openWs(`${baseWss}/phone`, { agent });
    phone.send(frameMsg(7));

    const raw = await got;
    const msg = JSON.parse(String(raw));
    assert.equal(msg.type, "frame");
    assert.equal(msg.seq, 7);
    assert.equal(msg.w, 224);

    const after = walkFiles(certDir);
    assert.deepEqual(after, before);

    phone.close();
    tab.close();
  });

  it("drops frames for a slow tab instead of queueing", () => {
    assert.equal(shouldDropForTab(256 * 1024), true);
    assert.equal(shouldDropForTab(256 * 1024 - 1), false);
  });

  it("serves the capture page over HTTPS", async () => {
    const body = await httpsGet(`${baseWss.replace("wss", "https")}/capture/index.html`);
    assert.match(body, /cap/);
  });

  it("answers 400 to a URL it can't decode and keeps running", async () => {
    const res = await httpsRequest(`${baseWss.replace("wss", "https")}/%ZZ`);
    assert.equal(res.status, 400);
    const body = await httpsGet(`${baseWss.replace("wss", "https")}/capture/index.html`);
    assert.match(body, /cap/);
  });

  it("survives a broken WebSocket frame from the phone", async () => {
    await sendBrokenFrame(18443);
    const body = await httpsGet(`${baseWss.replace("wss", "https")}/capture/index.html`);
    assert.match(body, /cap/);
  });
});

/** Open /phone by hand and send a frame with an opcode that doesn't exist. */
function sendBrokenFrame(port) {
  return new Promise((resolve, reject) => {
    const s = tls.connect(port, "127.0.0.1", { rejectUnauthorized: false }, () => {
      s.write(
        "GET /phone HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
      );
      s.once("data", () => {
        s.write(Buffer.from([0x83, 0x80, 0, 0, 0, 0])); // FIN + opcode 3, masked, empty
        setTimeout(() => {
          s.destroy();
          resolve();
        }, 300);
      });
    });
    s.on("error", reject);
  });
}

function httpsRequest(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { rejectUnauthorized: false }, (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode }));
      })
      .on("error", reject);
  });
}

function walkFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out.sort();
}

function onceMessage(ws) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("no message")), 5000);
    ws.once("message", (data) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

function openWs(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, opts);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { rejectUnauthorized: false }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      })
      .on("error", reject);
  });
}
