// Interactive Studio (Adaptive Split / Focus / Crowd Grid), States Gallery, and Morphs Gallery
// state machine, layout engine, pointer physics, and Metal HUD draw list generator.
import { textHeight, textWidth } from "../platform/text";
import type { HudLine, HudRect, HudText } from "../metal/renderer";
import type { CursorName, WindowEvent } from "../metal/window";
import type { CueKey, TaskKey } from "../sim/body";
import { Cast, type ViewSpec } from "../sim/cast";
import { activities, cues } from "../sim/reactions";
import { pushIcon, type IconId } from "./icons";
import { agentLabel, LABELS, PALETTE, REACTION_GROUP_A, REACTION_GROUP_B, TASK_KEYS } from "./palette";

export type AppMode = "adaptive" | "states" | "morphs";
export type AdaptiveView = "split" | "focus" | "grid";
export type FaceMode = "faces" | "glass" | "flat";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface HitRegion extends Rect {
  id: string;
  cursor: CursorName;
  onClick?: () => void;
  onHover?: (x: number, y: number) => void;
  onLeave?: () => void;
}

interface AgentMeta {
  id: number;
  task: TaskKey;
  tintIdx: number;
}

export interface FrameScene {
  cast: Cast;
  views: ViewSpec[];
  underBoxes: HudRect[];
  overBoxes: HudRect[];
  segments: HudLine[];
  texts: HudText[];
  activeAgents: number;
  viewSlots: number;
}

const MORPHS_LOOP_MS = 7100;
const MORPHS_TITLES = ["High five", "Joy", "Drowsy", "Heart", "Curious", "Frustrated", "Sad", "Startled"] as const;

export class GlassStudio {
  mode: AppMode;
  adaptiveView: AdaptiveView;
  selected = 0;
  applyAll = false;
  paused = false;
  speed = 1;
  faceMode: FaceMode = "faces";
  sizePreview: 0 | 24 | 48 | 96 = 0;

  readonly adaptiveCast: Cast;
  readonly statesCast: Cast;
  readonly morphsCast: Cast;
  readonly agents: AgentMeta[];

  private statesActive: boolean[] = activities.map(() => true);
  private statesDueMs: number[] = activities.map(([f]) => (f * 1000) / 60);
  private morphsDueMs: number[] = cues.map(([f]) => (f * 1000) / 60);

  private width = 1240;
  private height = 820;
  private railScroll = 0;
  private railMaxScroll = 0;
  private hoveredId = "";
  private stageRect: Rect = { x: 0, y: 0, w: 600, h: 600 };
  private stageDiameter = 500;
  private drag: { x: number; y: number; held: boolean } | null = null;
  private hitRegions: HitRegion[] = [];
  private activeHoverRegion: HitRegion | null = null;
  private lastLayoutKey = "";
  private fpsDisplay = 0;
  private gpuName = "Metal";

  constructor(options?: {
    mode?: AppMode;
    adaptiveView?: AdaptiveView;
    opening?: CueKey | "";
    paused?: boolean;
    gpuName?: string;
  }) {
    this.mode = options?.mode ?? "adaptive";
    this.adaptiveView = options?.adaptiveView ?? "split";
    this.paused = Boolean(options?.paused);
    if (options?.gpuName) this.gpuName = options.gpuName;

    // 100 character instances with staggered phases and starting activities
    this.agents = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      task: TASK_KEYS[Math.floor((i * TASK_KEYS.length) / 100)]!,
      tintIdx: 0,
    }));
    this.adaptiveCast = new Cast(
      this.agents.map((a) => ({
        id: a.id,
        task: a.task,
        phase: ((a.id * 71) % 101) * 0.091,
        colors: [PALETTE[0]!.baseHex, PALETTE[0]!.edgeHex] as const,
      })),
      128,
    );

    // States 4-up gallery
    this.statesCast = new Cast(
      activities.map(([, , base, edge], id) => ({ id, task: "ready" as TaskKey, phase: id * 0.1, colors: [base, edge] as const })),
      activities.length,
    );

    // Morphs 8-up gallery
    this.morphsCast = new Cast(
      cues.map(([, , base, edge], id) => ({ id, task: "ready" as TaskKey, phase: id * 0.1, colors: [base, edge] as const })),
      cues.length,
    );

    const opening = options?.opening === undefined ? "pearl" : options.opening;
    if (this.mode === "adaptive" && this.adaptiveView !== "grid" && opening) {
      this.adaptiveCast.cue(this.selected, opening, this.paused);
    }
    if (this.mode === "states" && this.paused) {
      this.triggerGalleryStill(true);
    }
    if (this.mode === "morphs" && this.paused) {
      this.triggerGalleryStill(false);
    }
  }

  get activeCast(): Cast {
    return this.mode === "adaptive" ? this.adaptiveCast : this.mode === "states" ? this.statesCast : this.morphsCast;
  }

  setFps(fps: number): void {
    this.fpsDisplay = fps;
  }

  setViewport(width: number, height: number): void {
    this.width = Math.max(420, width);
    this.height = Math.max(420, height);
    this.lastLayoutKey = "";
  }

  private applyFaceModeToAll(): void {
    const val = this.faceMode === "flat" ? -1 : this.faceMode === "faces" ? 1 : 0;
    this.adaptiveCast.face = val;
    this.statesCast.face = val;
    this.morphsCast.face = val;
  }

  private triggerGalleryStill(isStates: boolean): void {
    if (isStates) {
      activities.forEach(([, key], id) => {
        this.statesCast.cue(id, "ready", false);
        this.statesCast.cue(id, key, true);
        this.statesDueMs[id] = Infinity;
      });
    } else {
      cues.forEach(([, key], id) => {
        this.morphsCast.cue(id, "ready", false);
        this.morphsCast.cue(id, key, true);
        this.morphsDueMs[id] = MORPHS_LOOP_MS - 2100;
      });
    }
  }

  setMode(next: AppMode): void {
    if (this.mode === next) return;
    this.releaseDrag();
    this.mode = next;
    this.lastLayoutKey = "";
    if (next === "states") {
      this.statesActive = activities.map(() => true);
      if (this.paused) this.triggerGalleryStill(true);
      else this.replayGallery(true);
    } else if (next === "morphs") {
      if (this.paused) this.triggerGalleryStill(false);
      else this.replayGallery(false);
    }
  }

  replayGallery(isStates: boolean): void {
    if (isStates) {
      activities.forEach(([frame], id) => {
        this.statesCast.cue(id, "ready", false);
        this.statesActive[id] = true;
        this.statesDueMs[id] = (frame * 1000) / 60 + 250;
      });
    } else {
      cues.forEach(([frame], id) => {
        this.morphsCast.cue(id, "ready", false);
        this.morphsDueMs[id] = (frame * 1000) / 60;
      });
    }
    this.paused = false;
  }

  setAdaptiveView(next: AdaptiveView): void {
    this.releaseDrag();
    if (next !== "split") {
      this.sizePreview = 0;
      this.applyAll = false;
    }
    this.adaptiveView = next;
    this.lastLayoutKey = "";
  }

  selectAgent(id: number): void {
    this.releaseDrag();
    if (id !== this.selected) {
      this.adaptiveCast.act(this.selected, "release");
      this.sizePreview = 0;
    }
    this.selected = Math.max(0, Math.min(99, id));
    if (this.adaptiveView === "grid") this.adaptiveView = "split";
    this.lastLayoutKey = "";
  }

  triggerCue(key: CueKey): void {
    const ids = this.applyAll ? this.agents.map((a) => a.id) : [this.selected];
    const isTask = TASK_KEYS.includes(key as TaskKey);
    for (const id of ids) {
      if (isTask) this.agents[id]!.task = key as TaskKey;
      this.adaptiveCast.cue(id, key, this.paused);
    }
  }

  setTint(paletteIdx: number): void {
    const shade = PALETTE[paletteIdx]!;
    const ids = this.applyAll ? this.agents.map((a) => a.id) : [this.selected];
    for (const id of ids) {
      this.agents[id]!.tintIdx = paletteIdx;
      this.adaptiveCast.tint(id, [shade.baseHex, shade.edgeHex]);
    }
  }

  replayPearl(): void {
    this.releaseDrag();
    this.adaptiveCast.cue(this.selected, "pearl", false);
    this.paused = false;
  }

  private stagePoint(x: number, y: number): [number, number] {
    const r = this.stageRect;
    return [(2 * (x - r.x) - r.w) / this.stageDiameter, (r.h - 2 * (y - r.y)) / this.stageDiameter];
  }

  private releaseDrag(): void {
    if (this.drag) {
      this.adaptiveCast.act(this.selected, "release");
      this.drag = null;
    }
  }

  /** Steps gallery cue timers & returns the active simulation dt in seconds. */
  step(rawDtSeconds: number): number {
    if (this.paused) return 0;
    const dt = Math.min(0.067, Math.max(0, rawDtSeconds)) * this.speed;
    const ms = dt * 1000;
    if (this.mode === "states") {
      for (let i = 0; i < this.statesDueMs.length; i++) {
        if (!Number.isFinite(this.statesDueMs[i]!)) continue;
        this.statesDueMs[i]! -= ms;
        if (this.statesDueMs[i]! <= 0) {
          this.statesCast.cue(i, activities[i]![1], false);
          this.statesDueMs[i] = Infinity;
        }
      }
    } else if (this.mode === "morphs") {
      for (let i = 0; i < this.morphsDueMs.length; i++) {
        this.morphsDueMs[i]! -= ms;
        if (this.morphsDueMs[i]! <= 0) {
          this.morphsCast.cue(i, cues[i]![1], false);
          this.morphsDueMs[i] = MORPHS_LOOP_MS;
        }
      }
    }
    return dt;
  }

  handleEvent(ev: WindowEvent): { needsRedraw: boolean; cursor: CursorName } {
    let cursor: CursorName = "default";
    let needsRedraw = false;

    if (ev.type === "resize") {
      this.setViewport(ev.width, ev.height);
      return { needsRedraw: true, cursor };
    }

    if (ev.type === "scroll" && this.mode === "adaptive" && this.adaptiveView === "split") {
      const railX = this.width - this.railWidth();
      if (ev.x >= railX && this.railMaxScroll > 0) {
        this.railScroll = Math.max(0, Math.min(this.railMaxScroll, this.railScroll + ev.dy));
        this.lastLayoutKey = "";
        needsRedraw = true;
      }
      return { needsRedraw, cursor };
    }

    if (ev.type === "key") {
      if (ev.key === "Space") {
        this.paused = !this.paused;
        needsRedraw = true;
      } else if (ev.key === "Escape") {
        if (this.mode !== "adaptive") this.setMode("adaptive");
        else if (this.sizePreview) {
          this.sizePreview = 0;
          this.lastLayoutKey = "";
        } else if (this.adaptiveView !== "split") {
          this.setAdaptiveView("split");
        }
        needsRedraw = true;
      } else if (ev.key === "1") {
        this.setMode("adaptive");
        needsRedraw = true;
      } else if (ev.key === "2") {
        this.setMode("states");
        needsRedraw = true;
      } else if (ev.key === "3") {
        this.setMode("morphs");
        needsRedraw = true;
      } else if (this.mode === "adaptive" && this.adaptiveView !== "focus") {
        const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10 };
        const offset = delta[ev.key];
        if (offset !== undefined) {
          this.selectAgent(this.selected + offset);
          needsRedraw = true;
        }
      }
      return { needsRedraw, cursor };
    }

    if (ev.type === "leave") {
      if (this.activeHoverRegion) {
        this.activeHoverRegion.onLeave?.();
        this.activeHoverRegion = null;
      }
      if (!this.drag && this.mode === "adaptive") {
        this.adaptiveCast.act(this.selected, "release");
      }
      if (this.hoveredId) {
        this.hoveredId = "";
        needsRedraw = true;
      }
      return { needsRedraw, cursor: "default" };
    }

    if (ev.type === "hover") {
      const hit = this.findHit(ev.x, ev.y);
      const nextHover = hit?.id ?? "";
      if (this.activeHoverRegion && this.activeHoverRegion !== hit) {
        this.activeHoverRegion.onLeave?.();
      }
      this.activeHoverRegion = hit ?? null;
      if (nextHover !== this.hoveredId) {
        this.hoveredId = nextHover;
        needsRedraw = true;
      }
      if (hit) {
        hit.onHover?.(ev.x, ev.y);
        cursor = hit.cursor;
      } else if (this.mode === "adaptive" && this.adaptiveView !== "grid" && this.inRect(this.stageRect, ev.x, ev.y)) {
        const actor = this.adaptiveCast.get(this.selected);
        if (!this.paused && actor.gesture !== "pearl") {
          const [sx, sy] = this.stagePoint(ev.x, ev.y);
          this.adaptiveCast.act(this.selected, "look", sx, sy, false);
        }
        cursor = actor.inviting ? "pointer" : "grab";
      } else if (this.mode === "adaptive") {
        this.adaptiveCast.act(this.selected, "release");
      }
      return { needsRedraw, cursor };
    }

    if (ev.type === "down") {
      const hit = this.findHit(ev.x, ev.y);
      if (hit) {
        hit.onClick?.();
        return { needsRedraw: true, cursor: hit.cursor };
      }
      if (this.mode === "adaptive" && this.adaptiveView !== "grid" && this.inRect(this.stageRect, ev.x, ev.y)) {
        this.drag = { x: ev.x, y: ev.y, held: false };
        return { needsRedraw: true, cursor: "grabbing" };
      }
      return { needsRedraw, cursor };
    }

    if (ev.type === "drag") {
      if (this.drag && this.mode === "adaptive" && !this.paused) {
        const [sx, sy] = this.stagePoint(ev.x, ev.y);
        if (!this.drag.held && Math.hypot(ev.x - this.drag.x, ev.y - this.drag.y) > 4) {
          this.drag.held = true;
          this.adaptiveCast.act(this.selected, "grab", sx, sy, false);
          needsRedraw = true;
        }
        if (this.drag.held) {
          this.adaptiveCast.act(this.selected, "move", sx, sy, false);
        }
        return { needsRedraw, cursor: "grabbing" };
      }
      return { needsRedraw, cursor };
    }

    if (ev.type === "up") {
      if (this.drag && this.mode === "adaptive") {
        if (!this.drag.held) {
          const [sx, sy] = this.stagePoint(ev.x, ev.y);
          this.adaptiveCast.act(this.selected, "tap", sx, sy, this.paused);
        }
        this.releaseDrag();
        return { needsRedraw: true, cursor: "grab" };
      }
      return { needsRedraw, cursor };
    }

    return { needsRedraw, cursor };
  }

  private inRect(r: Rect, x: number, y: number): boolean {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  private findHit(x: number, y: number): HitRegion | undefined {
    for (let i = this.hitRegions.length - 1; i >= 0; i--) {
      const r = this.hitRegions[i]!;
      if (this.inRect(r, x, y)) return r;
    }
    return undefined;
  }

  private railWidth(): number {
    return Math.round(Math.max(342, Math.min(390, this.width * 0.29)));
  }

  /** Builds the complete layout (glass views + HUD primitives) for the current frame. */
  buildFrame(scale: number, pixelBudgetFraction = 1): FrameScene {
    this.hitRegions = [];
    const underBoxes: HudRect[] = [];
    const overBoxes: HudRect[] = [];
    const segments: HudLine[] = [];
    const texts: HudText[] = [];
    const logicalViews: ViewSpec[] = [];

    const W = this.width;
    const H = this.height;

    const addHit = (r: HitRegion) => this.hitRegions.push(r);
    const isHov = (id: string) => this.hoveredId === id;

    const drawCenteredText = (
      text: string,
      rx: number,
      ry: number,
      rw: number,
      rh: number,
      size: number,
      color: number,
      bold = false,
      alpha = 1,
    ) => {
      const tw = textWidth(text, size, bold);
      const th = textHeight(size, bold);
      texts.push({
        x: rx + (rw - tw) * 0.5,
        y: ry + (rh - th) * 0.5 - 0.5,
        text,
        size,
        bold,
        color,
        alpha,
      });
    };

    const drawPillButton = (opts: {
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      label?: string;
      icon?: IconId;
      active?: boolean;
      disabled?: boolean;
      activeColor?: number;
      accentText?: number;
      radius?: number;
      fontSize?: number;
      bold?: boolean;
      target?: HudRect[];
      onClick: () => void;
    }) => {
      const hov = !opts.disabled && isHov(opts.id);
      const boxes = opts.target ?? overBoxes;
      const fillAlpha = opts.active ? 0.14 : hov ? 0.08 : 0;
      const borderAlpha = opts.active ? 0.09 : 0;
      if (fillAlpha > 0 || borderAlpha > 0) {
        boxes.push({
          x: opts.x,
          y: opts.y,
          w: opts.w,
          h: opts.h,
          radius: opts.radius ?? 9,
          color: 0xffffff,
          alpha: fillAlpha,
          borderColor: 0xffffff,
          borderAlpha,
          borderWidth: 1,
        });
      }
      const alpha = opts.disabled ? 0.34 : 1;
      const ink = opts.active ? (opts.activeColor ?? 0xffffff) : hov ? 0xffffff : (opts.accentText ?? 0xdce0ea);
      const fs = opts.fontSize ?? 12.5;
      if (opts.icon && opts.label) {
        const iconSize = 15;
        const tw = textWidth(opts.label, fs, Boolean(opts.bold));
        const th = textHeight(fs, Boolean(opts.bold));
        const gap = 6;
        const startX = opts.x + (opts.w - (iconSize + gap + tw)) * 0.5;
        pushIcon(segments, opts.icon, startX + iconSize * 0.5, opts.y + opts.h * 0.5, iconSize, ink, alpha);
        texts.push({
          x: startX + iconSize + gap,
          y: opts.y + (opts.h - th) * 0.5 - 0.5,
          text: opts.label,
          size: fs,
          bold: Boolean(opts.bold),
          color: ink,
          alpha,
        });
      } else if (opts.icon) {
        pushIcon(segments, opts.icon, opts.x + opts.w * 0.5, opts.y + opts.h * 0.5, 16, ink, alpha);
      } else if (opts.label) {
        drawCenteredText(opts.label, opts.x, opts.y, opts.w, opts.h, fs, ink, Boolean(opts.bold), alpha);
      }
      if (!opts.disabled) {
        addHit({ id: opts.id, x: opts.x, y: opts.y, w: opts.w, h: opts.h, cursor: "pointer", onClick: opts.onClick });
      }
    };

    const drawGlassContainer = (x: number, y: number, w: number, h: number, radius = 13, target: HudRect[] = overBoxes) => {
      target.push({
        x,
        y,
        w,
        h,
        radius,
        color: 0x191d2c,
        alpha: 0.62,
        borderColor: 0xffffff,
        borderAlpha: 0.14,
        borderWidth: 1,
      });
    };

    const drawModeTabs = (x: number, y: number): number => {
      const items: { id: AppMode; label: string; w: number }[] = [
        { id: "adaptive", label: "Studio", w: 62 },
        { id: "states", label: "States", w: 60 },
        { id: "morphs", label: "Morphs", w: 66 },
      ];
      const pad = 4;
      const totalW = items.reduce((s, it) => s + it.w, 0) + pad * 2 + 4;
      drawGlassContainer(x, y, totalW, 40, 13);
      let cx = x + pad;
      for (const it of items) {
        drawPillButton({
          id: `mode-${it.id}`,
          x: cx,
          y: y + pad,
          w: it.w,
          h: 32,
          label: it.label,
          active: this.mode === it.id,
          activeColor: 0xffffff,
          bold: this.mode === it.id,
          onClick: () => this.setMode(it.id),
        });
        cx += it.w + 2;
      }
      return totalW;
    };

    if (this.mode === "states" || this.mode === "morphs") {
      this.buildGalleryMode(
        this.mode === "states",
        W,
        H,
        logicalViews,
        underBoxes,
        overBoxes,
        segments,
        texts,
        addHit,
        isHov,
        drawGlassContainer,
        drawPillButton,
        drawCenteredText,
        drawModeTabs,
      );
    } else {
      this.buildAdaptiveMode(
        W,
        H,
        logicalViews,
        underBoxes,
        overBoxes,
        segments,
        texts,
        addHit,
        isHov,
        drawGlassContainer,
        drawPillButton,
        drawCenteredText,
        drawModeTabs,
      );
    }

    // Apply scale & pixel budget to Cast layout
    const effScale = scale * pixelBudgetFraction;
    const pixelW = Math.max(1, Math.round(W * effScale));
    const pixelH = Math.max(1, Math.round(H * effScale));
    const scaledViews: ViewSpec[] = logicalViews.map((v) => ({
      ...v,
      x: v.x * effScale,
      y: v.y * effScale,
      w: v.w * effScale,
      h: v.h * effScale,
      diameter: (v.diameter ?? Math.min(v.w, v.h)) * effScale,
    }));

    const layoutKey = `${this.mode}:${this.adaptiveView}:${this.selected}:${this.sizePreview}:${this.faceMode}:${pixelW}x${pixelH}:${this.railScroll}:${scaledViews.length}`;
    const cast = this.activeCast;
    if (layoutKey !== this.lastLayoutKey) {
      this.lastLayoutKey = layoutKey;
      cast.layout(scaledViews, pixelW, pixelH);
    }

    return {
      cast,
      views: scaledViews,
      underBoxes,
      overBoxes,
      segments,
      texts,
      activeAgents: cast.active.size,
      viewSlots: cast.slots.length,
    };
  }

  private buildAdaptiveMode(
    W: number,
    H: number,
    views: ViewSpec[],
    underBoxes: HudRect[],
    overBoxes: HudRect[],
    segments: HudLine[],
    texts: HudText[],
    addHit: (r: HitRegion) => void,
    isHov: (id: string) => boolean,
    drawGlassContainer: (x: number, y: number, w: number, h: number, r?: number, t?: HudRect[]) => void,
    drawPillButton: (opts: any) => void,
    drawCenteredText: (text: string, rx: number, ry: number, rw: number, rh: number, size: number, color: number, bold?: boolean, alpha?: number) => void,
    drawModeTabs: (x: number, y: number) => number,
  ): void {
    const selectedActor = this.adaptiveCast.get(this.selected);
    const selectedTint = PALETTE[this.agents[this.selected]!.tintIdx]!;
    const isGrid = this.adaptiveView === "grid";
    const isSplit = this.adaptiveView === "split";
    const railW = isSplit ? this.railWidth() : 0;
    const studioW = isGrid ? 0 : W - railW;

    // 1. Studio Pane (Split & Focus)
    if (!isGrid) {
      const pad = Math.round(Math.max(16, Math.min(28, studioW * 0.025)));
      const headerY = pad;
      const headerH = 40;

      // Footer geometry first so we know exact stage area
      const wideDock = studioW >= 960;
      const dockH = wideDock ? 45 : 80;
      const swatchH = 28;
      const hintH = 20;
      const footerH = hintH + 10 + dockH + 12 + swatchH;
      const footerY = H - pad - footerH;

      const stageX = pad;
      const stageY = headerY + headerH + 8;
      const stageW = Math.max(120, studioW - pad * 2);
      const stageH = Math.max(120, footerY - stageY - 8);
      this.stageRect = { x: stageX, y: stageY, w: stageW, h: stageH };

      const fit = Math.max(1, Math.min(stageW, stageH * 1.04, 920));
      const diameter = Math.max(1, this.sizePreview ? Math.min(this.sizePreview, fit) : fit);
      this.stageDiameter = diameter;
      const cx = stageX + stageW * 0.5;
      const cy = stageY + stageH * 0.5;

      views.push({
        id: this.selected,
        x: cx - fit * 0.5,
        y: cy - fit * 0.5,
        w: fit,
        h: fit,
        diameter: fit,
        zoom: diameter / fit,
        smooth: !this.paused,
      });

      // Header: Title + Mode tabs + Replay scene + Right tools
      let hx = pad;
      const showTitle = studioW >= 620;
      if (showTitle) {
        const title = "Glim";
        const tw = textWidth(title, 17, true);
        const th = textHeight(17, true);
        texts.push({ x: hx, y: headerY + (headerH - th) * 0.5, text: title, size: 17, bold: true, color: 0xf5f6fc });
        hx += tw + 14;
      }

      hx += drawModeTabs(hx, headerY) + 8;

      // Replay scene button (with golden progress bar during Pearl)
      const replayLabel = studioW >= 780 ? "Replay scene" : undefined;
      const replayW = replayLabel ? 118 : 40;
      drawGlassContainer(hx, headerY, replayW, headerH, 13);
      drawPillButton({
        id: "replay-pearl",
        x: hx + 4,
        y: headerY + 4,
        w: replayW - 8,
        h: 32,
        icon: "replay",
        label: replayLabel,
        bold: true,
        onClick: () => this.replayPearl(),
      });
      if (selectedActor.gesture === "pearl") {
        const prog = Math.min(1, Math.max(0, selectedActor.playhead / 11.84));
        overBoxes.push({
          x: hx + 8,
          y: headerY + headerH - 5,
          w: (replayW - 16) * prog,
          h: 2,
          radius: 1,
          color: 0xffdb97,
          alpha: 0.95,
        });
      }

      // Right-aligned tools pill + Focus open-rail button
      const focusToggleW = !isSplit ? 40 : 0;
      const toolsW = 160;
      const toolsX = studioW - pad - toolsW - (focusToggleW ? focusToggleW + 8 : 0);
      drawGlassContainer(toolsX, headerY, toolsW, headerH, 13);
      let tx = toolsX + 4;
      const toolBtn = (id: string, w: number, opts: { icon?: IconId; label?: string; active?: boolean; disabled?: boolean; onClick: () => void }) => {
        drawPillButton({
          id,
          x: tx,
          y: headerY + 4,
          w,
          h: 32,
          icon: opts.icon,
          label: opts.label,
          active: opts.active,
          disabled: opts.disabled,
          activeColor: 0xf9dc9c,
          accentText: 0xd0d6e4,
          onClick: opts.onClick,
        });
        tx += w + 2;
      };
      toolBtn("tool-speed", 42, {
        label: `${this.speed}×`,
        active: this.speed !== 1,
        onClick: () => {
          this.speed = this.speed === 1 ? 0.5 : this.speed === 0.5 ? 0.25 : 1;
        },
      });
      toolBtn("tool-face", 34, {
        icon: this.faceMode === "faces" ? "eye" : "eyeOff",
        disabled: this.faceMode === "flat",
        onClick: () => {
          this.faceMode = this.faceMode === "faces" ? "glass" : "faces";
          this.applyFaceModeToAll();
        },
      });
      toolBtn("tool-mask", 34, {
        icon: "mask",
        active: this.faceMode === "flat",
        onClick: () => {
          this.faceMode = this.faceMode === "flat" ? "faces" : "flat";
          this.applyFaceModeToAll();
          this.lastLayoutKey = "";
        },
      });
      toolBtn("tool-pause", 34, {
        icon: this.paused ? "play" : "pause",
        active: this.paused,
        onClick: () => {
          this.paused = !this.paused;
        },
      });

      if (!isSplit) {
        const ox = studioW - pad - focusToggleW;
        drawGlassContainer(ox, headerY, focusToggleW, headerH, 13);
        drawPillButton({
          id: "open-rail",
          x: ox + 4,
          y: headerY + 4,
          w: 32,
          h: 32,
          icon: "grid",
          onClick: () => this.setAdaptiveView("split"),
        });
      }

      // Hint text
      const hint = this.paused
        ? "Paused. Press Space or Play to continue."
        : selectedActor.inviting
          ? "Tap the palm to meet it."
          : this.drag?.held
            ? "Let go to release."
            : this.sizePreview
              ? `Shown at ${this.sizePreview} px. Select Fit to restore.`
              : this.applyAll
                ? "State, reaction and tint changes apply to all 100 agents."
                : "Drag to stretch the glass. Tap to give it a nudge.";
      drawCenteredText(hint, pad, footerY, studioW - pad * 2, hintH, 12, 0xe3e6ee, false, 0.82);

      // Motion dock (Activities + Reactions)
      const dockY = footerY + hintH + 10;
      const activeTask = selectedActor.task;
      const activeGesture = selectedActor.gesture;

      if (wideDock) {
        const allKeys: (CueKey | "|")[] = [...TASK_KEYS, "|", ...REACTION_GROUP_A, "|", ...REACTION_GROUP_B];
        const widths = allKeys.map((k) => (k === "|" ? 11 : Math.round(textWidth(LABELS[k], 12.5, false) + 18)));
        const dockW = widths.reduce((a, b) => a + b, 0) + 12 + (allKeys.length - 1) * 3;
        const dockX = (studioW - dockW) * 0.5;
        drawGlassContainer(dockX, dockY, dockW, dockH, 15);
        let dx = dockX + 6;
        for (let i = 0; i < allKeys.length; i++) {
          const item = allKeys[i]!;
          const bw = widths[i]!;
          if (item === "|") {
            overBoxes.push({ x: dx + 5, y: dockY + 13, w: 1, h: 19, color: 0xffffff, alpha: 0.14 });
          } else {
            const active = item === activeTask || item === activeGesture;
            drawPillButton({
              id: `cue-${item}`,
              x: dx,
              y: dockY + 6,
              w: bw,
              h: 33,
              label: LABELS[item],
              active,
              activeColor: active ? selectedTint.edgeRgb : 0xffffff,
              onClick: () => this.triggerCue(item),
            });
          }
          dx += bw + 3;
        }
      } else {
        const dockW = Math.min(studioW - pad * 2, 560);
        const dockX = (studioW - dockW) * 0.5;
        drawGlassContainer(dockX, dockY, dockW, dockH, 15);
        const innerW = dockW - 12;
        // Row 1: 5 tasks
        const tGap = 4;
        const tw = (innerW - tGap * 4) / 5;
        for (let i = 0; i < TASK_KEYS.length; i++) {
          const key = TASK_KEYS[i]!;
          const active = key === activeTask;
          const bx = dockX + 6 + i * (tw + tGap);
          if (!active) {
            overBoxes.push({
              x: bx,
              y: dockY + 6,
              w: tw,
              h: 31,
              radius: 9,
              color: 0xffffff,
              alpha: 0.035,
            });
          }
          drawPillButton({
            id: `cue-${key}`,
            x: bx,
            y: dockY + 6,
            w: tw,
            h: 31,
            label: LABELS[key],
            active,
            activeColor: active ? selectedTint.edgeRgb : 0xffffff,
            fontSize: 12,
            onClick: () => this.triggerCue(key),
          });
        }
        // Row 2: 8 reactions
        const rAll = [...REACTION_GROUP_A, ...REACTION_GROUP_B];
        const rGap = 3;
        const rw = (innerW - rGap * 7) / 8;
        for (let i = 0; i < rAll.length; i++) {
          const key = rAll[i]!;
          const active = key === activeGesture;
          const bx = dockX + 6 + i * (rw + rGap);
          drawPillButton({
            id: `cue-${key}`,
            x: bx,
            y: dockY + 42,
            w: rw,
            h: 31,
            label: LABELS[key],
            active,
            activeColor: active ? selectedTint.edgeRgb : 0xffffff,
            fontSize: 11.5,
            onClick: () => this.triggerCue(key),
          });
        }
      }

      // Tint swatches row
      const swY = dockY + dockH + 12;
      const swCount = PALETTE.length;
      const swStep = 36;
      const swStartX = (studioW - (swCount * 28 + (swCount - 1) * 8)) * 0.5;
      for (let i = 0; i < swCount; i++) {
        const shade = PALETTE[i]!;
        const sx = swStartX + i * swStep;
        const active = this.agents[this.selected]!.tintIdx === i;
        const hov = isHov(`tint-${i}`);
        if (active) {
          overBoxes.push({
            x: sx,
            y: swY,
            w: 28,
            h: 28,
            radius: 14,
            color: 0x000000,
            alpha: 0,
            borderColor: 0xffffff,
            borderAlpha: 0.95,
            borderWidth: 1.5,
          });
        }
        const sz = hov ? 21 : 18;
        const off = (28 - sz) * 0.5;
        overBoxes.push({
          x: sx + off,
          y: swY + off,
          w: sz,
          h: sz,
          radius: sz * 0.5,
          color: shade.baseRgb,
          color2: shade.edgeRgb,
          alpha: 1,
          swatch: true,
        });
        addHit({
          id: `tint-${i}`,
          x: sx,
          y: swY,
          w: 28,
          h: 28,
          cursor: "pointer",
          onClick: () => this.setTint(i),
        });
      }
    }

    // 2. Right Rail (Split) OR Full-Window Crowd Grid (Grid)
    if (isSplit || isGrid) {
      const rx = isGrid ? Math.round((W - Math.min(W - 40, Math.max(460, H - 150), 740)) * 0.5) : W - railW;
      const rw = isGrid ? W - rx * 2 : railW;
      const padX = 20;

      if (isSplit) {
        // Left hairline border of right rail
        underBoxes.push({ x: rx, y: 0, w: 1, h: H, color: 0xffffff, alpha: 0.09 });
      }

      // Rail header
      let cy = 22;
      if (isGrid) {
        drawModeTabs(20, 20);
      }
      const titleX = rx + padX;
      texts.push({ x: titleX, y: cy + 6, text: "Agents", size: 15.5, bold: true, color: 0xf5f6fc });
      const aw = textWidth("Agents", 15.5, true);
      texts.push({ x: titleX + aw + 6, y: cy + 8, text: "100", size: 13, color: 0xa4a8b6 });

      // Focus & Grid buttons on top-right of rail
      const btnY = cy + 2;
      if (isSplit) {
        drawPillButton({
          id: "rail-focus",
          x: rx + rw - padX - 66,
          y: btnY,
          w: 30,
          h: 30,
          icon: "focus",
          accentText: 0xa4a8b6,
          onClick: () => this.setAdaptiveView("focus"),
        });
        drawPillButton({
          id: "rail-grid",
          x: rx + rw - padX - 32,
          y: btnY,
          w: 30,
          h: 30,
          icon: "grid",
          accentText: 0xa4a8b6,
          onClick: () => this.setAdaptiveView("grid"),
        });
      } else {
        drawPillButton({
          id: "rail-return",
          x: rx + rw - padX - 32,
          y: btnY,
          w: 30,
          h: 30,
          icon: "focus",
          accentText: 0xa4a8b6,
          onClick: () => this.setAdaptiveView("split"),
        });
      }

      cy += 42;

      // 10x10 Agent Grid
      const gridW = rw - padX * 2;
      const cell = Math.floor(gridW / 10);
      const gridActualW = cell * 10;
      const gridStartX = rx + Math.floor((rw - gridActualW) * 0.5);
      const avatarSize = isGrid ? Math.min(cell - 8, 52) : Math.min(cell - 6, 26);

      // Compute available height for split rail vs grid
      const inspectorBlockH = isSplit ? 255 : 96;
      const gridVisibleTop = cy;
      const gridVisibleBottom = H - inspectorBlockH;
      const gridTotalH = cell * 10;
      this.railMaxScroll = Math.max(0, gridTotalH - Math.max(120, gridVisibleBottom - gridVisibleTop));
      this.railScroll = Math.min(this.railScroll, this.railMaxScroll);

      const gridClip = { x: rx, y: gridVisibleTop, w: rw, h: Math.max(100, gridVisibleBottom - gridVisibleTop) };

      for (let i = 0; i < 100; i++) {
        const col = i % 10;
        const row = Math.floor(i / 10);
        const gx = gridStartX + col * cell;
        const gy = gridVisibleTop + row * cell - this.railScroll;
        if (gy + cell < gridVisibleTop || gy > gridVisibleBottom) continue;

        const isSel = i === this.selected;
        const hov = isHov(`agent-${i}`);
        if (isSel || hov) {
          underBoxes.push({
            x: gx + 1,
            y: gy + 1,
            w: cell - 2,
            h: cell - 2,
            radius: 8,
            color: 0x87b2ff,
            alpha: isSel ? 0.14 : 0.05,
            borderColor: isSel ? 0xadceff : 0xffffff,
            borderAlpha: isSel ? 0.85 : 0.3,
            borderWidth: isSel ? 1.25 : 1,
            clip: gridClip,
          });
        }
        const avOff = (cell - avatarSize) * 0.5;
        views.push({
          id: i,
          x: gx + avOff,
          y: gy + avOff,
          w: avatarSize,
          h: avatarSize,
        });
        addHit({
          id: `agent-${i}`,
          x: gx,
          y: Math.max(gy, gridVisibleTop),
          w: cell,
          h: Math.min(gy + cell, gridVisibleBottom) - Math.max(gy, gridVisibleTop),
          cursor: "pointer",
          onClick: () => this.selectAgent(i),
        });
      }

      if (isSplit) {
        // Inspector sits cleanly below the 10x10 grid; bottom meter stays pinned to bottom (matching style.css)
        let iy = Math.min(gridVisibleTop + Math.min(gridTotalH, gridVisibleBottom - gridVisibleTop) + 14, H - 256);
        underBoxes.push({ x: rx + padX, y: iy, w: rw - padX * 2, h: 1, color: 0xffffff, alpha: 0.09 });
        iy += 12;

        // Subhead: Agent 01 · Activity [Fit]
        const curName = agentLabel(this.selected);
        texts.push({ x: rx + padX, y: iy + 4, text: curName, size: 14, bold: true, color: 0xf5f6fc });
        const actName = LABELS[selectedActor.gesture || selectedActor.task];
        texts.push({
          x: rx + padX + textWidth(curName, 14, true) + 9,
          y: iy + 5.5,
          text: actName,
          size: 12,
          color: 0xa4a8b6,
        });
        drawPillButton({
          id: "size-fit",
          x: rx + rw - padX - 40,
          y: iy,
          w: 40,
          h: 26,
          label: "Fit",
          active: this.sizePreview === 0,
          fontSize: 12,
          target: underBoxes,
          onClick: () => {
            this.sizePreview = 0;
            this.lastLayoutKey = "";
          },
        });

        iy += 34;

        // 3 Live Multi-Projection Size Preview Cards: 24px, 48px, 96px
        const sizes: readonly (24 | 48 | 96)[] = [24, 48, 96];
        const cardGap = 6;
        const totalCardsW = rw - padX * 2;
        const w1 = Math.floor((totalCardsW - cardGap * 2) * 0.30);
        const w2 = Math.floor((totalCardsW - cardGap * 2) * 0.31);
        const w3 = totalCardsW - cardGap * 2 - w1 - w2;
        const cardWidths = [w1, w2, w3] as const;
        const cardH = 122;
        let sx = rx + padX;
        for (let i = 0; i < 3; i++) {
          const sz = sizes[i]!;
          const cw = cardWidths[i]!;
          const active = this.sizePreview === sz;
          const hov = isHov(`size-${sz}`);
          if (active || hov) {
            underBoxes.push({
              x: sx,
              y: iy,
              w: cw,
              h: cardH,
              radius: 12,
              color: 0xffffff,
              alpha: active ? 0.06 : 0.03,
              borderColor: 0xffffff,
              borderAlpha: active ? 0.18 : 0.08,
              borderWidth: 1,
            });
          }
          views.push({
            id: this.selected,
            x: sx + (cw - sz) * 0.5,
            y: iy + 50 - sz * 0.5,
            w: sz,
            h: sz,
          });
          drawCenteredText(`${sz} px`, sx, iy + cardH - 22, cw, 18, 11.5, 0xa4a8b6);
          addHit({
            id: `size-${sz}`,
            x: sx,
            y: iy,
            w: cw,
            h: cardH,
            cursor: "pointer",
            onClick: () => {
              this.sizePreview = this.sizePreview === sz ? 0 : sz;
              this.lastLayoutKey = "";
            },
          });
          sx += cw + cardGap;
        }

        iy += cardH + 10;

        // Apply to all switch
        underBoxes.push({ x: rx + padX, y: iy, w: rw - padX * 2, h: 1, color: 0xffffff, alpha: 0.09 });
        iy += 8;
        texts.push({ x: rx + padX, y: iy + 7, text: "Apply to all", size: 13, color: 0xc6c9d1 });
        const swX = rx + rw - padX - 30;
        const swY = iy + 7;
        overBoxes.push({
          x: swX,
          y: swY,
          w: 30,
          h: 17,
          radius: 8.5,
          color: this.applyAll ? 0x417ffc : 0x42464e,
          alpha: 1,
        });
        overBoxes.push({
          x: swX + (this.applyAll ? 15 : 3),
          y: swY + 3,
          w: 11,
          h: 11,
          radius: 5.5,
          color: 0xeef0f4,
          alpha: 1,
        });
        addHit({
          id: "toggle-all",
          x: rx + padX,
          y: iy,
          w: rw - padX * 2,
          h: 32,
          cursor: "pointer",
          onClick: () => {
            this.applyAll = !this.applyAll;
          },
        });
      } else {
        // Grid Controls: React all, Pause, Return to stage
        const gy = H - 84;
        const buttons = [
          { id: "grid-react", label: "React all", w: 86, onClick: () => this.agents.forEach((a) => this.adaptiveCast.cue(a.id, "joy", this.paused)) },
          { id: "grid-pause", label: this.paused ? "Play" : "Pause", w: 68, onClick: () => (this.paused = !this.paused) },
          { id: "grid-back", label: "Return to stage", w: 122, onClick: () => this.setAdaptiveView("split") },
        ];
        const totalW = buttons.reduce((s, b) => s + b.w, 0) + 16;
        let bx = rx + (rw - totalW) * 0.5;
        for (const b of buttons) {
          overBoxes.push({ x: bx, y: gy, w: b.w, h: 32, radius: 9, color: 0xffffff, alpha: isHov(b.id) ? 0.16 : 0.09 });
          drawCenteredText(b.label, bx, gy, b.w, 32, 12.5, 0xf5f6fc);
          addHit({ id: b.id, x: bx, y: gy, w: b.w, h: 32, cursor: "pointer", onClick: b.onClick });
          bx += b.w + 8;
        }
      }

      // Bottom Meter (Metal · N visible | XX fps)
      const my = H - 40;
      underBoxes.push({ x: rx + padX, y: my, w: rw - padX * 2, h: 1, color: 0xffffff, alpha: 0.09 });
      overBoxes.push({ x: rx + padX, y: my + 16, w: 6, h: 6, radius: 3, color: 0x58e2bb, alpha: 1 });
      const visibleCount = isSplit ? 100 : 100;
      texts.push({
        x: rx + padX + 13,
        y: my + 11.5,
        text: `${this.gpuName} · ${visibleCount} visible`,
        size: 12,
        color: 0x9398a6,
      });
      const fpsText = this.paused ? "Paused" : this.fpsDisplay > 0 ? `${this.fpsDisplay} fps` : "";
      if (fpsText) {
        const fw = textWidth(fpsText, 12, false, true);
        texts.push({ x: rx + rw - padX - fw, y: my + 11.5, text: fpsText, size: 12, mono: true, color: 0x9398a6 });
      }
    }
  }

  private buildGalleryMode(
    isStates: boolean,
    W: number,
    H: number,
    views: ViewSpec[],
    underBoxes: HudRect[],
    overBoxes: HudRect[],
    segments: HudLine[],
    texts: HudText[],
    addHit: (r: HitRegion) => void,
    isHov: (id: string) => boolean,
    drawGlassContainer: (x: number, y: number, w: number, h: number, r?: number, t?: HudRect[]) => void,
    drawPillButton: (opts: any) => void,
    drawCenteredText: (text: string, rx: number, ry: number, rw: number, rh: number, size: number, color: number, bold?: boolean, alpha?: number) => void,
    drawModeTabs: (x: number, y: number) => number,
  ): void {
    const pad = 22;
    const title = isStates ? "Glim · States" : "Glim · Reactions";
    texts.push({ x: pad, y: pad + 9, text: title, size: 17, bold: true, color: 0xf5f6fc });
    drawModeTabs(pad + textWidth(title, 17, true) + 16, pad);

    const fpsText = this.paused ? "Paused" : this.fpsDisplay > 0 ? `${this.fpsDisplay} fps · ${this.gpuName}` : this.gpuName;
    const fw = textWidth(fpsText, 12, false, true);
    texts.push({ x: W - pad - fw, y: pad + 12, text: fpsText, size: 12, mono: true, color: 0x9398a6 });

    const topY = pad + 56;
    const bottomH = 74;
    const availW = W - pad * 2;
    const availH = Math.max(200, H - topY - bottomH);

    const items = isStates ? activities : cues;
    const cols = isStates ? (availW / availH > 1.55 ? 4 : 2) : availW / availH < 0.9 ? 2 : 4;
    const rows = Math.ceil(items.length / cols);
    const cellSize = Math.floor(Math.min(availW / cols, (availH - rows * 26) / rows, 360));
    const gridW = cols * cellSize;
    const gridH = rows * (cellSize + 24);
    const startX = Math.floor((W - gridW) * 0.5);
    const startY = Math.floor(topY + (availH - gridH) * 0.5);

    for (let id = 0; id < items.length; id++) {
      const col = id % cols;
      const row = Math.floor(id / cols);
      const cx = startX + col * cellSize;
      const cy = startY + row * (cellSize + 24);
      const hitId = `gallery-${id}`;
      const hov = isHov(hitId);
      if (hov) {
        underBoxes.push({
          x: cx + 8,
          y: cy + 8,
          w: cellSize - 16,
          h: cellSize - 16,
          radius: 28,
          color: 0xffffff,
          alpha: 0.04,
          borderColor: 0xffffff,
          borderAlpha: 0.1,
          borderWidth: 1,
        });
      }
      const glassSize = Math.max(32, cellSize - 18);
      views.push({
        id,
        x: cx + (cellSize - glassSize) * 0.5,
        y: cy + (cellSize - glassSize) * 0.5,
        w: glassSize,
        h: glassSize,
      });

      const key = items[id]![1];
      let caption: string;
      if (isStates) {
        caption = this.statesActive[id] ? LABELS[key] : `${LABELS[key]} (Idle)`;
      } else {
        const actor = this.morphsCast.get(id);
        caption = id === 0 && actor.inviting ? "High five · Tap palm!" : MORPHS_TITLES[id]!;
      }
      drawCenteredText(caption, cx, cy + cellSize - 2, cellSize, 20, 12.5, hov ? 0xf5f6fc : 0xa4a8b6, hov);

      addHit({
        id: hitId,
        x: cx,
        y: cy,
        w: cellSize,
        h: cellSize + 20,
        cursor: "pointer",
        onClick: () => {
          if (isStates) {
            const next = !this.statesActive[id];
            this.statesActive[id] = next;
            this.statesDueMs[id] = Infinity;
            this.statesCast.cue(id, next ? (key as TaskKey) : "ready", this.paused);
          } else {
            this.morphsCast.cue(id, key, this.paused);
            this.morphsDueMs[id] = MORPHS_LOOP_MS;
          }
        },
        onHover:
          isStates && key === "listening"
            ? (mx, my) => {
                const lx = (2 * (mx - cx)) / cellSize - 1;
                const ly = 1 - (2 * (my - cy)) / cellSize;
                this.statesCast.act(id, "look", lx, ly, this.paused);
              }
            : undefined,
        onLeave:
          isStates && key === "listening"
            ? () => {
                this.statesCast.act(id, "release");
              }
            : undefined,
      });
    }

    // Bottom floating pill
    const navH = 42;
    const navY = H - navH - 18;
    const faceBtns: { mode: FaceMode; label: string; w: number }[] = [
      { mode: "faces", label: "Faces", w: 62 },
      { mode: "glass", label: "Glass", w: 60 },
      { mode: "flat", label: "Silhouettes", w: 88 },
    ];
    const modeGroupW = faceBtns.reduce((s, b) => s + b.w, 0) + 12;
    const navW = modeGroupW + 8 + 36 + 4 + 36 + 8;
    const navX = Math.floor((W - navW) * 0.5);
    drawGlassContainer(navX, navY, navW, navH, 21);

    let nx = navX + 6;
    for (const fb of faceBtns) {
      drawPillButton({
        id: `face-${fb.mode}`,
        x: nx,
        y: navY + 5,
        w: fb.w,
        h: 32,
        label: fb.label,
        radius: 16,
        active: this.faceMode === fb.mode,
        onClick: () => {
          this.faceMode = fb.mode;
          this.applyFaceModeToAll();
        },
      });
      nx += fb.w + 2;
    }
    nx += 6;
    drawPillButton({
      id: "gallery-replay",
      x: nx,
      y: navY + 5,
      w: 34,
      h: 32,
      icon: "replay",
      radius: 16,
      onClick: () => this.replayGallery(isStates),
    });
    nx += 38;
    drawPillButton({
      id: "gallery-pause",
      x: nx,
      y: navY + 5,
      w: 34,
      h: 32,
      icon: this.paused ? "play" : "pause",
      radius: 16,
      active: this.paused,
      onClick: () => {
        this.paused = !this.paused;
      },
    });
  }
}
