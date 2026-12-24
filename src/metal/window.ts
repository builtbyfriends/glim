// Single-process raw-Bun native macOS window host with CADisplayLink 60/120 Hz pacing,
// full pointer/hover/drag/scroll/keyboard handling, and zero-CPU kqueue sleep when paused.
import { CString, dlopen, type Pointer } from "bun:ffi";
import { nsColor } from "../platform/color";
import { findSleep, wake, WOKEN, type Sleep } from "../platform/wait";
import { defineClass, getClass, message, nsString, selector, type ObjectPointer, withAutoreleasePool } from "../platform/objc";

const get = message({ args: ["ptr", "ptr"], returns: "ptr" });
const getObject = message({ args: ["ptr", "ptr", "ptr"], returns: "ptr" });
const getInteger = message({ args: ["ptr", "ptr"], returns: "i64" });
const getNumber = message({ args: ["ptr", "ptr"], returns: "f64" });
const getBool = message({ args: ["ptr", "ptr"], returns: "bool" });
const responds = message({ args: ["ptr", "ptr", "ptr"], returns: "bool" });
const linkTo = message({ args: ["ptr", "ptr", "ptr", "ptr"], returns: "ptr" });
const addTo = message({ args: ["ptr", "ptr", "ptr", "ptr"], returns: "void" });
const setRange = message({ args: ["ptr", "ptr", "f32", "f32", "f32"], returns: "void" });
const copyValue = message({ args: ["ptr", "ptr", "ptr", "u64"], returns: "void" });
const getEvent = message({ args: ["ptr", "ptr", "u64", "ptr", "ptr", "bool"], returns: "ptr" });
const initMenuItem = message({ args: ["ptr", "ptr", "ptr", "ptr", "ptr"], returns: "ptr" });
const run = message({ args: ["ptr", "ptr"], returns: "void" });
const setObject = message({ args: ["ptr", "ptr", "ptr"], returns: "void" });
const setBool = message({ args: ["ptr", "ptr", "bool"], returns: "void" });
const setInteger = message({ args: ["ptr", "ptr", "i64"], returns: "void" });
const setPair = message({ args: ["ptr", "ptr", "f64", "f64"], returns: "void" });

const { symbols: quartz } = dlopen("/System/Library/Frameworks/QuartzCore.framework/QuartzCore", {
  CACurrentMediaTime: { args: [], returns: "f64" },
});

const ACTIVATION_POLICY_REGULAR = 0;
const ACTIVATION_POLICY_PROHIBITED = 2;
const STYLE_BORDERLESS = 0;
const STYLE_WINDOWED = 1 | 2 | 4 | 8;
const EVENT_MASK_ANY = 0xffff_ffff_ffff_ffffn;
const TERMINATE_CANCEL = 0;
const EVENT = {
  mouseDown: 1,
  mouseUp: 2,
  mouseMoved: 5,
  mouseDragged: 6,
  mouseExited: 9,
  keyDown: 10,
  scrollWheel: 22,
};
const MODIFIER = { shift: 1 << 17, control: 1 << 18, option: 1 << 19, command: 1 << 20 };
const RUN_LOOP_MODE = "kCFRunLoopDefaultMode";
const MENU_KEYS = new Set(["q", "h", "m", "w"]);

const KEYS: Record<string, string> = {
  "\r": "Enter",
  "\u0003": "Enter",
  "\t": "Tab",
  "\u001b": "Escape",
  " ": "Space",
  "\uf700": "ArrowUp",
  "\uf701": "ArrowDown",
  "\uf702": "ArrowLeft",
  "\uf703": "ArrowRight",
};

export type CursorName = "default" | "pointer" | "grab" | "grabbing";
const CURSOR_SELECTOR: Record<CursorName, string> = {
  default: "arrowCursor",
  pointer: "pointingHandCursor",
  grab: "openHandCursor",
  grabbing: "closedHandCursor",
};

export type WindowEvent =
  | { type: "down"; x: number; y: number; clicks: number }
  | { type: "drag"; x: number; y: number }
  | { type: "up"; x: number; y: number }
  | { type: "hover"; x: number; y: number }
  | { type: "leave" }
  | { type: "scroll"; dy: number; x: number; y: number }
  | { type: "key"; key: string; shift: boolean; command: boolean }
  | { type: "resize"; width: number; height: number; scale: number };

export interface NativeWindow {
  readonly layer: ObjectPointer;
  width: number;
  height: number;
  scale: number;
  maxRefreshHz: number;
  setTitle(title: string): void;
  setCursor(cursor: CursorName): void;
  setAnimating(active: boolean): void;
  requestFrame(): void;
  close(): void;
  run(): Promise<void>;
}

const create = (cls: ObjectPointer): ObjectPointer => get(get(cls, selector("alloc")), selector("init"))!;
const textOf = (str: ObjectPointer | null): string =>
  str ? new CString(get(str, selector("UTF8String")) as Pointer).toString() : "";

function structOf(obj: ObjectPointer, property: string, count: number): number[] {
  const out = new Float64Array(count);
  copyValue(getObject(obj, selector("valueForKey:"), nsString(property)), selector("getValue:size:"), out, BigInt(out.byteLength));
  return [...out];
}

function addAppMenu(app: ObjectPointer, title: string): void {
  const item = (label: string, action: string, key: string) =>
    initMenuItem(
      get(getClass("NSMenuItem"), selector("alloc")),
      selector("initWithTitle:action:keyEquivalent:"),
      nsString(label),
      selector(action),
      nsString(key),
    );
  const appMenu = create(getClass("NSMenu"));
  setObject(appMenu, selector("addItem:"), item(`Hide ${title}`, "hide:", "h"));
  setObject(appMenu, selector("addItem:"), item("Minimize", "performMiniaturize:", "m"));
  setObject(appMenu, selector("addItem:"), item("Close Window", "performClose:", "w"));
  setObject(appMenu, selector("addItem:"), item(`Quit ${title}`, "terminate:", "q"));
  const rootItem = create(getClass("NSMenuItem"));
  const menuBar = create(getClass("NSMenu"));
  setObject(rootItem, selector("setSubmenu:"), appMenu);
  setObject(menuBar, selector("addItem:"), rootItem);
  setObject(app, selector("setMainMenu:"), menuBar);
}

let delegateSeq = 0;

export function openNativeWindow(
  options: { title: string; width: number; height: number; hidden?: boolean },
  onEvent: (event: WindowEvent) => void,
  onTick: (nowMs: number) => void,
): NativeWindow {
  const hidden = Boolean(options.hidden || process.env.GLASS_HIDDEN === "1");
  let open = true;
  let animating = true;
  let dirty = true;
  let pointerInside = false;
  let currentCursor: CursorName = "default";
  let width = options.width;
  let height = options.height;
  let scale = 2;
  let maxRefreshHz = 60;
  let link: ObjectPointer | undefined;

  const nowMs = () => quartz.CACurrentMediaTime() * 1000;
  let lastTick = 0;

  const delegateClass = defineClass(`GlassWindowDelegate_${++delegateSeq}`, "NSObject", {
    "windowWillClose:": {
      returns: "void",
      call: () => {
        open = false;
        wake();
      },
    },
    "windowDidResize:": {
      returns: "void",
      call: () => {
        const [, , w, h] = withAutoreleasePool(() => structOf(contentView, "frame", 4)) as [number, number, number, number];
        width = w;
        height = h;
        scale = getNumber(window, selector("backingScaleFactor")) || 2;
        dirty = true;
        onEvent({ type: "resize", width, height, scale });
        wake();
      },
    },
    "windowDidChangeBackingProperties:": {
      returns: "void",
      call: () => {
        scale = getNumber(window, selector("backingScaleFactor")) || 2;
        dirty = true;
        onEvent({ type: "resize", width, height, scale });
        wake();
      },
    },
    "windowDidChangeScreen:": {
      returns: "void",
      call: () => {
        followDisplay();
        wake();
      },
    },
    "refreshed:": {
      returns: "void",
      call: () => {
        if (!open) return;
        if (animating || dirty) {
          dirty = false;
          lastTick = nowMs();
          onTick(lastTick);
        }
        wake();
      },
    },
    "applicationShouldTerminate:": {
      returns: "u64",
      call: () => {
        open = false;
        wake();
        return TERMINATE_CANCEL;
      },
    },
  });

  const { app, window, contentView, delegate, layer } = withAutoreleasePool(() => {
    const app = get(getClass("NSApplication"), selector("sharedApplication"))!;
    const delegate = create(delegateClass);
    setInteger(app, selector("setActivationPolicy:"), hidden ? ACTIVATION_POLICY_PROHIBITED : ACTIVATION_POLICY_REGULAR);
    setObject(app, selector("setDelegate:"), delegate);
    addAppMenu(app, options.title);
    run(app, selector("finishLaunching"));

    const window = create(getClass("NSWindow"));
    const contentView = create(getClass("NSView"));
    const layer = create(getClass("CALayer"));
    setObject(contentView, selector("setLayer:"), layer);
    setBool(contentView, selector("setWantsLayer:"), true);
    setBool(window, selector("setReleasedWhenClosed:"), false);
    setInteger(window, selector("setStyleMask:"), hidden ? STYLE_BORDERLESS : STYLE_WINDOWED);
    setObject(window, selector("setTitle:"), nsString(options.title));
    setObject(window, selector("setBackgroundColor:"), nsColor(0x0e1014));
    setObject(
      window,
      selector("setAppearance:"),
      getObject(getClass("NSAppearance"), selector("appearanceNamed:"), nsString("NSAppearanceNameDarkAqua")),
    );
    setObject(window, selector("setContentView:"), contentView);
    setPair(window, selector("setContentSize:"), options.width, options.height);
    setPair(window, selector("setContentMinSize:"), 420, 420);
    setBool(window, selector("setAcceptsMouseMovedEvents:"), true);

    if (hidden) {
      setPair(window, selector("setFrameOrigin:"), -16_000, -16_000);
      setObject(window, selector("orderBack:"), null);
    } else {
      run(window, selector("center"));
      setObject(window, selector("makeKeyAndOrderFront:"), null);
      setBool(app, selector("activateIgnoringOtherApps:"), true);
    }
    setObject(window, selector("setDelegate:"), delegate);
    return { app, window, contentView, delegate, layer };
  });

  scale = getNumber(window, selector("backingScaleFactor")) || 2;
  {
    const [, , w, h] = withAutoreleasePool(() => structOf(contentView, "frame", 4)) as [number, number, number, number];
    if (w > 0 && h > 0) {
      width = w;
      height = h;
    }
  }

  function followDisplay(): void {
    withAutoreleasePool(() => {
      if (link) run(link, selector("invalidate"));
      link = undefined;
      const screen = get(window, selector("screen")) ?? get(getClass("NSScreen"), selector("mainScreen"));
      const make = selector("displayLinkWithTarget:selector:");
      if (!screen || !responds(screen, selector("respondsToSelector:"), make)) return;
      link = linkTo(screen, make, delegate, selector("refreshed:"))!;
      maxRefreshHz = Math.max(60, Number(getInteger(screen, selector("maximumFramesPerSecond"))) || 60);
      setRange(link, selector("setPreferredFrameRateRange:"), maxRefreshHz, maxRefreshHz, maxRefreshHz);
      addTo(link, selector("addToRunLoop:forMode:"), get(getClass("NSRunLoop"), selector("currentRunLoop")), nsString(RUN_LOOP_MODE));
      setBool(link, selector("setPaused:"), !animating);
    });
  }
  followDisplay();

  function handleEvent(ev: ObjectPointer): boolean {
    const type = Number(getInteger(ev, selector("type")));
    const flags = Number(getInteger(ev, selector("modifierFlags")));
    const has = (m: number) => (flags & m) !== 0;

    if (type === EVENT.keyDown) {
      const chars = textOf(get(ev, selector("characters")));
      const key =
        KEYS[chars] ?? (has(MODIFIER.command) ? textOf(get(ev, selector("charactersIgnoringModifiers"))).toLowerCase() : chars);
      if (has(MODIFIER.command) && MENU_KEYS.has(key) && !has(MODIFIER.shift) && !has(MODIFIER.option)) return false;
      onEvent({ type: "key", key, shift: has(MODIFIER.shift), command: has(MODIFIER.command) });
      return true;
    }

    if (type === EVENT.scrollWheel) {
      const raw = getNumber(ev, selector("scrollingDeltaY"));
      const precise = getBool(ev, selector("hasPreciseScrollingDeltas"));
      const dy = -raw * (precise ? 1 : 16);
      const [x, fromBottom] = structOf(ev, "locationInWindow", 2) as [number, number];
      onEvent({ type: "scroll", dy, x, y: height - fromBottom });
      return false;
    }

    if (type === EVENT.mouseExited) {
      if (pointerInside) {
        pointerInside = false;
        onEvent({ type: "leave" });
      }
      return false;
    }

    if (type === EVENT.mouseMoved) {
      const [x, fromBottom] = structOf(ev, "locationInWindow", 2) as [number, number];
      const y = height - fromBottom;
      if (x >= 0 && x <= width && y >= 0 && y <= height) {
        pointerInside = true;
        onEvent({ type: "hover", x, y });
      } else if (pointerInside) {
        pointerInside = false;
        onEvent({ type: "leave" });
      }
      return false;
    }

    if (type === EVENT.mouseDown || type === EVENT.mouseDragged || type === EVENT.mouseUp) {
      const [x, fromBottom] = structOf(ev, "locationInWindow", 2) as [number, number];
      const y = height - fromBottom;
      if (type === EVENT.mouseDown && y >= 0) {
        onEvent({ type: "down", x, y, clicks: Number(getInteger(ev, selector("clickCount"))) });
      } else if (type === EVENT.mouseDragged) {
        onEvent({ type: "drag", x, y });
      } else if (type === EVENT.mouseUp) {
        onEvent({ type: "up", x, y });
      }
    }
    return false;
  }

  function drainEvents(): void {
    withAutoreleasePool(() => {
      const mode = nsString(RUN_LOOP_MODE);
      const next = selector("nextEventMatchingMask:untilDate:inMode:dequeue:");
      let ev: ObjectPointer | null;
      while ((ev = getEvent(app, next, EVENT_MASK_ANY, null, mode, true))) {
        if (Number(getInteger(ev, selector("type"))) === WOKEN) continue;
        if (!handleEvent(ev)) setObject(app, selector("sendEvent:"), ev);
      }
    });
  }

  return {
    layer,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get scale() {
      return scale;
    },
    get maxRefreshHz() {
      return maxRefreshHz;
    },
    setTitle(title) {
      withAutoreleasePool(() => setObject(window, selector("setTitle:"), nsString(title)));
    },
    setCursor(cursor) {
      if (hidden || cursor === currentCursor) return;
      currentCursor = cursor;
      withAutoreleasePool(() => {
        const cur = get(getClass("NSCursor"), selector(CURSOR_SELECTOR[cursor]));
        if (cur) run(cur, selector("set"));
      });
    },
    setAnimating(active) {
      if (active === animating) return;
      animating = active;
      if (link) withAutoreleasePool(() => setBool(link!, selector("setPaused:"), !active));
      if (active) wake();
    },
    requestFrame() {
      dirty = true;
      wake();
    },
    close() {
      open = false;
      wake();
    },
    async run() {
      let sleep: Sleep | undefined;
      let lookedForSleep = -Infinity;

      // Render opening frame immediately
      dirty = false;
      lastTick = nowMs();
      onTick(lastTick);

      while (open) {
        drainEvents();
        if (dirty) {
          dirty = false;
          lastTick = nowMs();
          onTick(lastTick);
        } else if (animating && !link && nowMs() - lastTick >= 1000 / 60) {
          lastTick = nowMs();
          onTick(lastTick);
        }

        if (!animating && !sleep && performance.now() - lookedForSleep >= 1000) {
          sleep = await findSleep(app, RUN_LOOP_MODE);
          lookedForSleep = performance.now();
          continue;
        }
        if (sleep) {
          sleep(animating ? 16 : 500);
          await Bun.sleep(0);
          continue;
        }
        await Bun.sleep(animating ? 4 : 16);
      }

      withAutoreleasePool(() => {
        if (link) run(link, selector("invalidate"));
        run(window, selector("close"));
      });
    },
  };
}
