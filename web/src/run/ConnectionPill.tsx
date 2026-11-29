import { STATUS_LABEL, type ConnectionStatus } from "../robot/esp32Robot";
import "./ConnectionPill.css";

// Whether the real robot is connected, for the site's top bar. Connecting and
// retrying count as disconnected; the dot's colour and the tooltip tell them apart.

export default function ConnectionPill({ link }: { link: ConnectionStatus }) {
  return (
    <span className={`link link-${link}`} role="status" title={STATUS_LABEL[link]}>
      <span className="dot" aria-hidden /> {link === "connected" ? "Connected" : "Disconnected"}
    </span>
  );
}
