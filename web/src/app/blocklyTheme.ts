import * as Blockly from "blockly";

// Blockly theme for kids: bigger, rounded block text and soft backgrounds that
// match the app. Block colours stay as defined in blocks.ts.
export const kidsTheme = Blockly.Theme.defineTheme("roomba-kids", {
  name: "roomba-kids",
  base: Blockly.Themes.Zelos,
  startHats: true, // "when Run is pressed" gets a rounded hat, like Scratch
  fontStyle: {
    family: '"Nunito Variable", "Nunito", ui-rounded, system-ui, sans-serif',
    weight: "800",
    size: 15,
  },
  componentStyles: {
    workspaceBackgroundColour: "#fbf8f2",
    toolboxBackgroundColour: "#f4efe7",
    toolboxForegroundColour: "#2b2d42",
    flyoutBackgroundColour: "#efe8dd",
    flyoutForegroundColour: "#2b2d42",
    flyoutOpacity: 1,
    scrollbarColour: "#d9cfc0",
    scrollbarOpacity: 0.8,
    insertionMarkerColour: "#8fb4ff",
    insertionMarkerOpacity: 0.5,
  },
});
