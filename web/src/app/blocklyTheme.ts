import * as Blockly from "blockly";

// Blockly theme for kids: bigger, rounded block text and soft backgrounds that
// match the app. Block colours stay as defined in blocks.ts.
export const kidsTheme = Blockly.Theme.defineTheme("roomba-kids", {
  name: "roomba-kids",
  base: Blockly.Themes.Zelos,
  startHats: true, // "when Run is pressed" gets a rounded hat, like Scratch
  fontStyle: {
    family: '"Lexend Variable", "Lexend", system-ui, sans-serif',
    weight: "600",
    size: 15,
  },
  componentStyles: {
    workspaceBackgroundColour: "#f7f9fd",
    toolboxBackgroundColour: "#e9edf7",
    toolboxForegroundColour: "#2b2d42",
    flyoutBackgroundColour: "#e1e7f4",
    flyoutForegroundColour: "#2b2d42",
    flyoutOpacity: 1,
    scrollbarColour: "#b9c2d8",
    scrollbarOpacity: 0.8,
    insertionMarkerColour: "#8fb4ff",
    insertionMarkerOpacity: 0.5,
  },
});
