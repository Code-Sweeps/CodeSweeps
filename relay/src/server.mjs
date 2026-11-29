import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { isValidFrame, shouldDropForTab } from "./frame.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const certDir = process.env.RELAY_CERT_DIR || path.join(root, "certs");
const webRoot =
  process.env.RELAY_WEB_ROOT || path.join(root, "..", "web", "dist");
const httpPort = Number(process.env.RELAY_HTTP_PORT || 8080);
const httpsPort = Number(process.env.RELAY_HTTPS_PORT || 8443);

const keyPath = path.join(certDir, "key.pem");
const certPath = path.join(certDir, "cert.pem");

if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  console.error(`Missing certs in ${certDir}. Run: npm run cert`);
  process.exit(1);
}

const credentials = {
  key: fs.readFileSync(keyPath),
  cert: fs.readFileSync(certPath),
};

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
};

function serveStatic(req, res, allowRemote) {
  if (!allowRemote) {
    const host = req.socket.remoteAddress;
    if (host !== "127.0.0.1" && host !== "::1" && host !== "::ffff:127.0.0.1") {
      res.writeHead(403).end("loopback only");
      return;
    }
  }

  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch {
    res.writeHead(400).end("bad request"); // e.g. "/%ZZ"; throwing here would stop the relay
    return;
  }
  if (urlPath.endsWith("/")) urlPath += "index.html";
  if (urlPath === "/") urlPath = "/index.html";

  const filePath = path.normalize(path.join(webRoot, urlPath));
  if (!filePath.startsWith(path.normalize(webRoot))) {
    res.writeHead(403).end("forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}

const httpsServer = https.createServer(credentials, (req, res) => {
  serveStatic(req, res, true);
});

const httpServer = http.createServer((req, res) => {
  serveStatic(req, res, false);
});

const phoneWss = new WebSocketServer({ noServer: true });
const framesWss = new WebSocketServer({ noServer: true });

const tabs = new Set();

httpsServer.on("upgrade", (req, socket, head) => {
  const { pathname } = new URL(req.url || "/", "https://localhost");
  if (pathname === "/phone") {
    phoneWss.handleUpgrade(req, socket, head, (ws) => {
      phoneWss.emit("connection", ws, req);
    });
    return;
  }
  socket.destroy();
});

httpServer.on("upgrade", (req, socket, head) => {
  const remote = req.socket.remoteAddress;
  if (remote !== "127.0.0.1" && remote !== "::1" && remote !== "::ffff:127.0.0.1") {
    socket.destroy();
    return;
  }
  const { pathname } = new URL(req.url || "/", "http://localhost");
  if (pathname === "/frames") {
    framesWss.handleUpgrade(req, socket, head, (ws) => {
      framesWss.emit("connection", ws, req);
    });
    return;
  }
  socket.destroy();
});

// A socket with no "error" listener throws on a broken frame and stops the
// relay. ws closes the socket after the error, so logging it is enough.
const logSocketError = (who) => (err) => console.warn(`${who} socket: ${err.message}`);

framesWss.on("connection", (ws) => {
  tabs.add(ws);
  ws.on("error", logSocketError("tab"));
  ws.on("close", () => tabs.delete(ws));
});

phoneWss.on("connection", (ws) => {
  ws.on("error", logSocketError("phone"));
  ws.on("message", (data, isBinary) => {
    if (isBinary) return;
    let msg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!isValidFrame(msg)) return;
    const raw = JSON.stringify(msg);
    for (const tab of tabs) {
      if (tab.readyState === 1 && !shouldDropForTab(tab.bufferedAmount)) {
        tab.send(raw);
      }
    }
  });
});

for (const [server, port] of [[httpsServer, httpsPort], [httpServer, httpPort]]) {
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use. Is another relay running?`);
    } else {
      console.error(`relay: ${err.message}`);
    }
    process.exit(1);
  });
}

httpsServer.listen(httpsPort, "0.0.0.0", () => {
  httpServer.listen(httpPort, "127.0.0.1", () => {
    console.log(`ready https=0.0.0.0:${httpsPort} http=127.0.0.1:${httpPort}`);
  });
});
