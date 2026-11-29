// Every export is a React component made by duotone() below; the linter can't
// tell, and only hot reloading would be affected, so this rule is off here.
/* eslint-disable react/only-export-components */
import type { ComponentProps } from "react";
import {
  ArrowCircleUpLeftIcon,
  ArrowCircleUpRightIcon,
  ArrowCounterClockwiseIcon,
  ArrowFatDownIcon,
  ArrowFatLeftIcon,
  ArrowFatRightIcon,
  ArrowFatUpIcon,
  ArrowCircleLeftIcon,
  ArrowCircleRightIcon,
  ArrowUUpLeftIcon,
  BellIcon,
  BrainIcon,
  CameraIcon,
  CheckCircleIcon,
  CodeIcon,
  ColumnsIcon,
  ConfettiIcon,
  LightbulbIcon,
  LockIcon,
  LockOpenIcon,
  MapTrifoldIcon,
  MonitorIcon,
  MusicNotesIcon,
  PlayIcon,
  PuzzlePieceIcon,
  RepeatIcon,
  RobotIcon,
  StackIcon,
  StarIcon,
  StopIcon,
  TimerIcon,
  type Icon as PhosphorIcon,
} from "@phosphor-icons/react";

// The app's icons: Phosphor (phosphor-icons.com, MIT licence), in its duotone
// style. The outline is ink, like the rest of the app, and the second layer is
// filled with a pastel colour that says what the icon is (gold star, butter
// bell), which gives them a bit of depth instead of flat lines. The colours
// are the .duo-* classes in App.css. One place, so every screen matches.

export type Tone = "gold" | "butter" | "mint" | "sky" | "pink" | "lilac" | "orange" | "peach" | "white";

export type AppIconProps = Omit<ComponentProps<PhosphorIcon>, "weight">;
export type AppIcon = (props: AppIconProps) => React.JSX.Element;

function duotone(Base: PhosphorIcon, tone: Tone): AppIcon {
  return function DuotoneIcon({ className = "", ...rest }: AppIconProps) {
    return <Base weight="duotone" className={`duo duo-${tone} ${className}`.trim()} {...rest} />;
  };
}

// Moving and pointing
export const ArrowLeft = duotone(ArrowCircleLeftIcon, "sky");
export const ArrowRight = duotone(ArrowCircleRightIcon, "sky");
export const KeyUp = duotone(ArrowFatUpIcon, "white");
export const KeyDown = duotone(ArrowFatDownIcon, "white");
export const KeyLeft = duotone(ArrowFatLeftIcon, "white");
export const KeyRight = duotone(ArrowFatRightIcon, "white");
export const KeyUpLeft = duotone(ArrowCircleUpLeftIcon, "white");
export const KeyUpRight = duotone(ArrowCircleUpRightIcon, "white");
export const Undo = duotone(ArrowUUpLeftIcon, "white");
export const BackToStart = duotone(ArrowCounterClockwiseIcon, "white");

// Running
export const Play = duotone(PlayIcon, "white");
export const Stop = duotone(StopIcon, "white");
export const Done = duotone(CheckCircleIcon, "white");

// Levels
export const Star = duotone(StarIcon, "gold");
export const Bell = duotone(BellIcon, "butter");
export const BlockLimit = duotone(StackIcon, "peach");
export const Party = duotone(ConfettiIcon, "pink");
export const Hint = duotone(LightbulbIcon, "butter");
export const Lock = duotone(LockIcon, "lilac");
export const LockOpen = duotone(LockOpenIcon, "mint");
export const Check = duotone(CheckCircleIcon, "mint");

// Views and modes
export const MapView = duotone(MapTrifoldIcon, "sky");
export const BothViews = duotone(ColumnsIcon, "sky");
export const Camera = duotone(CameraIcon, "sky");
export const Code = duotone(CodeIcon, "butter");
export const Blocks = duotone(PuzzlePieceIcon, "lilac");
export const Train = duotone(BrainIcon, "pink");

// Blocks and setup
export const Music = duotone(MusicNotesIcon, "pink");
export const Repeat = duotone(RepeatIcon, "orange");
export const Timer = duotone(TimerIcon, "orange");
export const Monitor = duotone(MonitorIcon, "sky");
export const Robot = duotone(RobotIcon, "sky");

/** The plain Phosphor star, for drawing filled silhouettes (the map's sticker shadows). */
export { StarIcon, BellIcon, CheckCircleIcon };
