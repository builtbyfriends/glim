import type { ReactionKey, TaskKey } from "./body";

export type GalleryCue = readonly [frame: number, key: ReactionKey, baseHex: string, edgeHex: string];
export type GalleryActivity = readonly [frame: number, key: TaskKey, baseHex: string, edgeHex: string];

// Stagger the cues so all eight silhouettes can be read together before the tap.
export const cues: readonly GalleryCue[] = [
  [26, "highFive", "#407dff", "#17d9ff"],
  [35, "joy", "#ff9c18", "#fff179"],
  [2, "drowsy", "#9250ff", "#ff83f3"],
  [45, "love", "#fa377e", "#ff979c"],
  [9, "curious", "#12bada", "#78ffbf"],
  [49, "frustrated", "#ff4a28", "#ffb72a"],
  [0, "sad", "#2687ff", "#6aeaff"],
  [44, "startled", "#13d895", "#78ffbf"],
];

// Start from the same resting pool. An activity keeps running until it is
// interrupted. Its clock resumes after a reaction has melted away.
export const activities: readonly GalleryActivity[] = [
  [17, "listening", "#307aff", "#3cebff"],
  [24, "thinking", "#8650ff", "#f784ff"],
  [30, "working", "#ff7629", "#ffdf69"],
  [13, "waiting", "#06c6a1", "#8cffe4"],
];
