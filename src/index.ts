// Glim — Procedural melted-glass character engine in raw Bun + Apple Metal.
export { body, nodeCount, tasks, type BodyActor, type CueKey, type ReactionKey, type TaskKey } from "./sim/body";
export { PixelBudget } from "./sim/budget";
export { Cast, stills, stride, type AgentConfig, type PointerAction, type ViewSpec } from "./sim/cast";
export { activities, cues, type GalleryActivity, type GalleryCue } from "./sim/reactions";
export { MetalGlassRenderer, type HudLine, type HudRect, type HudText, type RenderFrameInput } from "./metal/renderer";
export { GLASS_MSL_SHADERS } from "./metal/shaders";
export { openNativeWindow, type CursorName, type NativeWindow, type WindowEvent } from "./metal/window";
export { GlassStudio, type AdaptiveView, type AppMode, type FaceMode, type FrameScene } from "./ui/hud";
export { PALETTE, TASK_KEYS, type PaletteEntry } from "./ui/palette";
