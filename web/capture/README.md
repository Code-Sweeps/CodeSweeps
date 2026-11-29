# web/capture: the phone's capture page (WS1)

Owned by **WS1 Phone capture** (`stream:capture`). The start of arrows T3 and R2: this page runs on
the phone mounted on the Roomba (any Android or iPhone with a rear camera).

| Task                     | Issue | Goes here                                                                     |
| ------------------------ | ----- | ----------------------------------------------------------------------------- |
| WS1-1 Phone capture page | #6    | `index.html`, `capture.ts`: rear camera, 224 x 224 crop, JPEG frames over WSS |

Built by Vite as a second entry point next to the smartboard app, and served by the relay over
HTTPS (`relay/`), because the phone's browser only allows the camera on a secure page.

Open `https://<laptop-ip>:8443/capture/` on the phone after accepting the self-signed certificate.
