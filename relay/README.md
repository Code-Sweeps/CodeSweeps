# relay: the laptop relay (WS1)

Owned by **WS1 Phone capture** (`stream:capture`). A small Node server on the laptop, in the middle
of arrows T3 and R2.

| Task           | Issue | Goes here                               |
| -------------- | ----- | --------------------------------------- |
| WS0-2 Scaffold | #3    | `package.json`, empty `src/server.mjs`  |
| WS1-2 Relay    | #7    | `src/server.mjs`, `src/cert.mjs`, tests |

- **Receives:** frames from the phone on `wss://<laptop-ip>:8443/phone`.
- **Sends:** the same frames to the smartboard tab on `ws://127.0.0.1:8080/frames` (loopback only),
  and serves the built web app on `http://localhost:8080`.
- **Rule:** writes nothing to disk except its certificate.
