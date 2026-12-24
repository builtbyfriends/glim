import type { CueKey, ReactionKey, TaskKey } from "../sim/body";

export interface PaletteEntry {
  name: string;
  baseHex: string;
  edgeHex: string;
  baseRgb: number;
  edgeRgb: number;
}

export const PALETTE: readonly PaletteEntry[] = [
  { name: "Blue", baseHex: "#407dff", edgeHex: "#17d9ff", baseRgb: 0x407dff, edgeRgb: 0x17d9ff },
  { name: "Violet", baseHex: "#9250ff", edgeHex: "#ff83f3", baseRgb: 0x9250ff, edgeRgb: 0xff83f3 },
  { name: "Rose", baseHex: "#fa377e", edgeHex: "#ff979c", baseRgb: 0xfa377e, edgeRgb: 0xff979c },
  { name: "Amber", baseHex: "#ff8428", edgeHex: "#ffe46b", baseRgb: 0xff8428, edgeRgb: 0xffe46b },
  { name: "Mint", baseHex: "#14db95", edgeHex: "#7effe8", baseRgb: 0x14db95, edgeRgb: 0x7effe8 },
  { name: "Turquoise", baseHex: "#12bada", edgeHex: "#78ffbf", baseRgb: 0x12bada, edgeRgb: 0x78ffbf },
];

export const LABELS: Record<CueKey, string> = {
  ready: "Idle",
  listening: "Listening",
  thinking: "Thinking",
  working: "Working",
  waiting: "Waiting",
  pearl: "Pearl",
  joy: "Joy",
  sad: "Sad",
  frustrated: "Frustrated",
  curious: "Curious",
  startled: "Startled",
  drowsy: "Drowsy",
  love: "Heart",
  highFive: "High five",
};

export const TASK_KEYS: readonly TaskKey[] = ["ready", "listening", "thinking", "working", "waiting"];
export const REACTION_GROUP_A: readonly ReactionKey[] = ["joy", "sad", "frustrated", "curious"];
export const REACTION_GROUP_B: readonly ReactionKey[] = ["startled", "drowsy", "love", "highFive"];

export const agentLabel = (id: number): string => `Agent ${String(id + 1).padStart(2, "0")}`;
