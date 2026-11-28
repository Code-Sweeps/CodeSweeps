# relay: the laptop relay (WS1)

Owned by **WS1 Phone capture** (`stream:capture`). A small Node server on the laptop, in the middle
of arrows T3 and R2.

## Listeners

| Bind | Port | Why |
| ---- | ---- | --- |
| `0.0.0.0:8443` HTTPS + `/phone` WebSocket | Phone | Camera needs a secure origin; any phone on the classroom Wi-Fi opens the capture page here |
| `127.0.0.1:8080` HTTP + `/frames` WebSocket | Smartboard tab | Loopback only so other devices cannot watch the camera feed; `http://localhost` can still open `ws://` to the ESP32 later |

The HTTPS server also serves `web/dist` (including `capture/`). The HTTP server serves the same
files to the laptop browser at `http://127.0.0.1:8080`.

## One-time certificate

```bash
cd relay
npm install
npm run cert   # writes relay/certs/ (gitignored)
```

On the phone, open `https://<laptop-ip>:8443/capture/`, accept the certificate warning once, then
allow the camera. The phone remembers that certificate; do not regenerate unless you must.

## Run

```bash
cd web && npm run build
cd ../relay && npm start
```

Then on the laptop: `http://127.0.0.1:8080/` (levels UI with live camera).  
On the phone: `https://<laptop-ip>:8443/capture/`.

## Rules

- Validates each phone message as a frame envelope, then forwards with no history
- Drops a frame for any `/frames` client whose `bufferedAmount` is ≥ 256 KB
- Writes nothing to disk while relaying (certs only, via `npm run cert`)
