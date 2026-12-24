# Glim

Procedural melted-glass characters rendered natively on macOS in raw Bun (`bun:ffi`) + Apple Metal — zero browser, zero WebView, zero C/Swift/Rust toolchain.

Glim renders pure, transparent glass characters directly on any surface using a 20-lobe implicit-surface optical shader, deterministic 60 Hz spring physics, shared multi-projection clocks, and artistic Micro-LOD so characters read cleanly from `22 pt` pills up to full-window portraits.

## Features

- **Character-only transparent rendering**: No backdrop, floor, or box — only the refractive glass silhouette composites onto the window surface.
- **Deterministic 60 Hz physics**: Identical poses across 30 / 60 / 120 Hz refresh rates, with 5 ongoing activities (`ready`, `listening`, `thinking`, `working`, `waiting`) and 9 reactions (`highFive`, `joy`, `love`, `curious`, `startled`, `drowsy`, `frustrated`, `sad`, `pearl`).
- **Artistic Micro-LOD**: Smoothly thickens silhouettes, enlarges/widens eyes, boosts corneal glints, and opens the mouth below `48 pt` Retina so small avatar sizes stay readable.
- **Single-pass Apple Metal renderer**: Double-buffered `MTLResourceStorageModeShared` instance buffers, `IOSurface` swapchain, `CADisplayLink` pacing, and zero-CPU `kqueue` sleep when paused.
- **100+ synchronized characters**: Multiple projections of the same character share one motion clock and sleep automatically when off-screen.

## Requirements

- macOS on Apple Silicon (or Metal-capable Mac)
- [Bun](https://bun.sh) `>= 1.5.0`

## Quick Start

```sh
bun install
bun start                          # Split view (stage + 100-character rail + 24/48/96px previews)
bun run states                     # 4-up States gallery (Listening, Thinking, Working, Waiting)
bun run morphs                     # 8-up Reactions gallery (High five, Joy, Drowsy, Heart, ...)
bun run grid                       # Full-window 100-character crowd
```

Extra flags:

```sh
bun run src/main.ts --view=focus --opening=highFive
bun run src/main.ts --unlock-fps                                     # 120 Hz ProMotion presentation
bun run src/main.ts --shot=glim.png --mode=states --frames=120       # Offscreen Metal PNG capture
```

## Controls

- **Stage**: hover to direct gaze (or steer the Listening wave), drag to grab and stretch the glass, click to nudge or meet an open High Five palm.
- **Keys**: `Space` play/pause, `Escape` restore size/view, `1` / `2` / `3` switch Studio / States / Morphs, Arrow keys navigate the 100-character grid, `Cmd+Q` quit.

## Test, Benchmark & AOT Native Binary

```sh
bun test                           # Simulation determinism, 40 reaction returns, and Metal render tests
bun run typecheck                  # Strict TypeScript check
bun run bench                      # Isolated Apple Metal frame-time, CPU, and RSS benchmark
bun run build                      # Trimmed standalone AOT macOS executable -> dist/glim
```

## License

[MIT](LICENSE)
