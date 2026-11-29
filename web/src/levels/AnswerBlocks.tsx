import { useEffect, useRef } from "react";
import * as Blockly from "blockly";
import { defineBlocks } from "../blocks/blocks";
import { pythonToBlocks } from "../blocks/pythonToBlocks";

interface Props {
  /** The answer in advanced-mode Python. */
  python: string;
  /** Look of the blocks, e.g. the kids' theme from the app shell. */
  theme?: Blockly.Theme;
}

/**
 * A level's answer drawn as real blocks that can't be moved or edited, so kids
 * copy them into their own program instead of having it done for them.
 */
export default function AnswerBlocks({ python, theme }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = ref.current;
    if (!div) return;
    defineBlocks();
    const ws = Blockly.inject(div, {
      theme,
      readOnly: true,
      renderer: "zelos",
      media: "/blockly-media/",
      zoom: { startScale: 0.85, controls: false, wheel: false },
      move: { scrollbars: false, drag: false, wheel: false },
    });
    Blockly.serialization.workspaces.load(pythonToBlocks(python, null).json, ws);
    // As tall as the blocks, so the whole answer shows without scrolling.
    const box = ws.getBlocksBoundingBox();
    div.style.height = `${Math.ceil((box.bottom - box.top) * ws.scale) + 48}px`;
    Blockly.svgResize(ws);
    ws.scrollCenter();
    return () => ws.dispose();
  }, [python, theme]);

  return <div ref={ref} className="answer-blocks" role="img" aria-label="The answer, as blocks" />;
}
