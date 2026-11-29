import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import { seesText, type PredictionSource, type VisionResult } from "./robotSeesText";
import "./RobotSees.css";

// The "Robot sees: water_bottle (87%)" readout, for the right panel under the
// camera view (WS5-1). It only shows the latest vision result; the runtime's
// "when I see" and "if I see" rules are separate.
//
// Until the vision module exists, pass `source={null}` and it says the camera
// is off.

export interface RobotSeesProps {
  source: PredictionSource | null;
}

export default function RobotSees({ source }: RobotSeesProps) {
  const [latest, setLatest] = useState<VisionResult | null>(null);

  useEffect(() => {
    if (!source) return;
    const off = source.onPrediction(setLatest);
    return () => {
      off();
      setLatest(null);
    };
  }, [source]);

  if (!source) {
    return (
      <p className="robot-sees robot-sees-off" role="status">
        <Camera className="icon" aria-hidden /> Camera is off
      </p>
    );
  }
  const seen = Boolean(latest?.variable);
  return (
    <p className={`robot-sees ${seen ? "robot-sees-on" : ""}`} role="status" aria-live="polite">
      <Camera className="icon" aria-hidden /> Robot sees: <strong>{seesText(latest)}</strong>
    </p>
  );
}
