import { useEffect, useRef } from "react";
import * as Blockly from "blockly";
import { defineBlocks } from "./blocks";
import { starterProgram, toolbox } from "./toolbox";

interface Props {
  /** Called once the workspace exists, so the parent can generate code from it. */
  onReady: (workspace: Blockly.WorkspaceSvg) => void;
  /** Extra inject options from the app shell, e.g. a theme or zoom level. */
  options?: Blockly.BlocklyOptions;
  /** Called just before the workspace goes away, while its blocks can still be read. */
  onDispose?: (workspace: Blockly.WorkspaceSvg) => void;
}

export default function BlocklyWorkspace({ onReady, options, onDispose }: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  // Read through a ref, so a new callback does not rebuild the workspace.
  const onDisposeRef = useRef(onDispose);
  useEffect(() => {
    onDisposeRef.current = onDispose;
  }, [onDispose]);

  useEffect(() => {
    if (!divRef.current) return;
    defineBlocks();
    const workspace = Blockly.inject(divRef.current, {
      toolbox,
      renderer: "zelos", // Scratch-style blocks
      media: "/blockly-media/", // served locally so it works offline in class
      trashcan: true,
      zoom: { controls: true, wheel: true, startScale: 0.9, maxScale: 2, minScale: 0.5 },
      move: { scrollbars: true, drag: true, wheel: false },
      grid: { spacing: 32, length: 2, colour: "#e3e8ef", snap: true },
      ...options,
    });
    Blockly.serialization.workspaces.load(starterProgram, workspace);
    onReady(workspace);
    return () => {
      onDisposeRef.current?.(workspace);
      workspace.dispose();
    };
  }, [onReady, options]);

  return <div ref={divRef} className="blockly-area" />;
}
