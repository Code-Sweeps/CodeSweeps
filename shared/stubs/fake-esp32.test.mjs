// node --test: the fake ESP32 speaks the contract and keeps the watchdog.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startFakeEsp32 } from "./fake-esp32.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(opts = {}) {
  const logs = [];
  const esp = startFakeEsp32({ port: 0, log: (m) => logs.push(m), ...opts });
  const port = await esp.ready;
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const packets = [];
  ws.onmessage = (e) => packets.push(JSON.parse(e.data));
  await new Promise((r) => (ws.onopen = r));
  const done = async () => {
    ws.close();
    await esp.close();
  };
  return { esp, ws, packets, logs, done };
}

test("sends contract telemetry and counts encoders while driving", async () => {
  const { ws, packets, done } = await connect();
  await sleep(200);
  assert.deepEqual(Object.keys(packets[0]).sort(), ["bumpLeft", "bumpRight", "encLeft", "encRight"]);
  const start = packets.at(-1).encLeft;
  ws.send(JSON.stringify({ cmd: "drive", left: 200, right: 200 }));
  await sleep(300);
  assert.ok(packets.at(-1).encLeft - start > 50);
  await done();
});

test("accepts valid commands and rejects bad ones", async () => {
  const { esp, ws, logs, done } = await connect();
  ws.send(JSON.stringify({ cmd: "drive", left: 150, right: -150 }));
  ws.send(JSON.stringify({ cmd: "sound", id: 1 }));
  ws.send(JSON.stringify({ cmd: "stop" }));
  ws.send(JSON.stringify({ cmd: "drive", left: 900, right: 0 }));
  ws.send(JSON.stringify({ cmd: "fly" }));
  ws.send("not json");
  await sleep(150);
  assert.deepEqual(esp.received, [
    { cmd: "drive", left: 150, right: -150 },
    { cmd: "sound", id: 1 },
    { cmd: "stop" },
  ]);
  assert.equal(logs.filter((l) => l.startsWith("rejected")).length, 3);
  await done();
});

test("watchdog stops the wheels when commands stop", async () => {
  const { esp, ws, logs, done } = await connect({ watchdogMs: 150 });
  ws.send(JSON.stringify({ cmd: "drive", left: 150, right: 150 }));
  await sleep(50);
  assert.deepEqual(esp.wheels(), { left: 150, right: 150 });
  await sleep(300);
  assert.deepEqual(esp.wheels(), { left: 0, right: 0 });
  assert.ok(logs.includes("watchdog stop"));
  await done();
});

test("bump shows up in telemetry", async () => {
  const { esp, packets, done } = await connect();
  esp.bump("left");
  await sleep(200);
  assert.ok(packets.some((p) => p.bumpLeft && !p.bumpRight));
  await done();
});
