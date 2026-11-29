import CameraView from "../frames/CameraView";

// Teach mode's full-width space (WS9-1). The Teach panel itself (#12, in
// ../teach/) mounts here; until it exists, this shows the live camera and
// what is coming, so the layout can be tried now.

export default function TeachSlot() {
  return (
    <section className="teach-slot" aria-label="Teach the robot">
      <div className="teach-camera">
        <CameraView />
      </div>
      <div className="teach-side">
        <h2>Teach the robot to see</h2>
        <p>Hold an object in front of the robot's camera, give it a name, and the robot learns to spot it.</p>
        <p className="teach-soon">Coming soon: name it and press Capture.</p>
      </div>
    </section>
  );
}
