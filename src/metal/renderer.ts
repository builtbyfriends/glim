// Raw Bun + Apple Metal renderer for Melted Glass + native HUD.
// Single MTLRenderCommandEncoder pass per frame: under-boxes -> instanced Melted Glass -> over-boxes -> vector icons -> CoreText glyph atlas.
// Uses double-buffered MTLResourceStorageModeShared buffers and an IOSurface swapchain presented via CALayer.
import { CString, dlopen, toArrayBuffer, type Pointer } from "bun:ffi";
import { srgb } from "../platform/color";
import { GlyphAtlas } from "../platform/glyphs";
import { getClass, message, nsString, selector, type ObjectPointer, withAutoreleasePool } from "../platform/objc";
import { stride } from "../sim/cast";
import { GLASS_MSL_SHADERS } from "./shaders";

const { symbols: metalLib } = dlopen("/System/Library/Frameworks/Metal.framework/Metal", {
  MTLCreateSystemDefaultDevice: { args: [], returns: "ptr" },
});
const { symbols: ioSurface } = dlopen("/System/Library/Frameworks/IOSurface.framework/IOSurface", {
  IOSurfaceCreate: { args: ["ptr"], returns: "ptr" },
  IOSurfaceGetBaseAddress: { args: ["ptr"], returns: "ptr" },
  IOSurfaceGetBytesPerRow: { args: ["ptr"], returns: "u64" },
  IOSurfaceIsInUse: { args: ["ptr"], returns: "bool" },
  IOSurfaceLock: { args: ["ptr", "u32", "ptr"], returns: "i32" },
  IOSurfaceUnlock: { args: ["ptr", "u32", "ptr"], returns: "i32" },
  IOSurfaceSetValue: { args: ["ptr", "ptr", "ptr"], returns: "void" },
});
const { symbols: cg } = dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", {
  CGColorSpaceCopyPropertyList: { args: ["ptr"], returns: "ptr" },
  CGBitmapContextCreate: { args: ["ptr", "u64", "u64", "u64", "u64", "ptr", "u32"], returns: "ptr" },
  CGBitmapContextCreateImage: { args: ["ptr"], returns: "ptr" },
  CGContextRelease: { args: ["ptr"], returns: "void" },
  CGImageRelease: { args: ["ptr"], returns: "void" },
});
const { symbols: imageIO } = dlopen("/System/Library/Frameworks/ImageIO.framework/ImageIO", {
  CGImageDestinationCreateWithData: { args: ["ptr", "ptr", "u64", "ptr"], returns: "ptr" },
  CGImageDestinationAddImage: { args: ["ptr", "ptr", "ptr"], returns: "void" },
  CGImageDestinationFinalize: { args: ["ptr"], returns: "bool" },
});

const get = message({ args: ["ptr", "ptr"], returns: "ptr" });
const getObject = message({ args: ["ptr", "ptr", "ptr"], returns: "ptr" });
const getAt = message({ args: ["ptr", "ptr", "u64"], returns: "ptr" });
const getLength = message({ args: ["ptr", "ptr"], returns: "u64" });
const run = message({ args: ["ptr", "ptr"], returns: "void" });
const setObject = message({ args: ["ptr", "ptr", "ptr"], returns: "void" });
const setPair = message({ args: ["ptr", "ptr", "ptr", "ptr"], returns: "void" });
const setInteger = message({ args: ["ptr", "ptr", "u64"], returns: "void" });
const setBool = message({ args: ["ptr", "ptr", "bool"], returns: "void" });
const setNumber = message({ args: ["ptr", "ptr", "f64"], returns: "void" });
const setClearColor = message({ args: ["ptr", "ptr", "f64", "f64", "f64", "f64"], returns: "void" });
const numberFrom = message({ args: ["ptr", "ptr", "i64"], returns: "ptr" });
const compileLibrary = message({ args: ["ptr", "ptr", "ptr", "ptr", "ptr"], returns: "ptr" });
const makePipeline = message({ args: ["ptr", "ptr", "ptr", "ptr"], returns: "ptr" });
const describeTexture = message({ args: ["ptr", "ptr", "u64", "u64", "u64", "bool"], returns: "ptr" });
const makeTexture = message({ args: ["ptr", "ptr", "ptr", "ptr", "u64"], returns: "ptr" });
const makeBuffer = message({ args: ["ptr", "ptr", "u64", "u64"], returns: "ptr" });
const setBuffer = message({ args: ["ptr", "ptr", "ptr", "u64", "u64"], returns: "void" });
const setBytes = message({ args: ["ptr", "ptr", "ptr", "u64", "u64"], returns: "void" });
const setFragmentTexture = message({ args: ["ptr", "ptr", "ptr", "u64"], returns: "void" });
const drawInstances = message({ args: ["ptr", "ptr", "u64", "u64", "u64", "u64"], returns: "void" });

// Metal & CoreGraphics constants
const BGRA8 = 80;
const USAGE_RENDER_TARGET = 4;
const USAGE_SHADER_READ = 1;
const BLEND_ONE = 1;
const BLEND_ONE_MINUS_ALPHA = 5;
const LOAD_CLEAR = 2;
const STORE = 1;
const TRIANGLE_STRIP = 4;
const STORAGE_SHARED = 0;
const PIXEL_FORMAT_BGRA = 0x42475241;
const ALPHA_PREMUL_FIRST = 2;
const BYTE_ORDER_32_LITTLE = 2 << 12;
const MAX_SURFACES = 4;

const BOX_WORDS = 16;
const SEG_WORDS = 8;
const GLYPH_WORDS = 12;
const BUFFER_ALIGN = 256;
const align = (bytes: number): number => (bytes + BUFFER_ALIGN - 1) & ~(BUFFER_ALIGN - 1);

export interface HudRect {
  x: number;
  y: number;
  w: number;
  h: number;
  radius?: number;
  color: number;
  color2?: number;
  alpha?: number;
  borderColor?: number;
  borderAlpha?: number;
  borderWidth?: number;
  swatch?: boolean;
  clip?: { x: number; y: number; w: number; h: number };
}

export interface HudLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: number;
  color: number;
  alpha?: number;
}

export interface HudText {
  x: number;
  y: number;
  text: string;
  size: number;
  bold?: boolean;
  mono?: boolean;
  color: number;
  alpha?: number;
  clip?: { x: number; y: number; w: number; h: number };
}

export interface RenderFrameInput {
  width: number;
  height: number;
  scale: number;
  glassData: Float32Array;
  glassCount: number;
  underBoxes?: readonly HudRect[];
  overBoxes?: readonly HudRect[];
  segments?: readonly HudLine[];
  texts?: readonly HudText[];
  clearRgba?: readonly [number, number, number, number];
  wait?: boolean;
}

interface SharedBuffer {
  buffer: ObjectPointer;
  bytes: number;
  floats: Float32Array;
  uints: Uint32Array;
}

interface FrameSlot {
  glass?: SharedBuffer;
  boxes?: SharedBuffer;
  segments?: SharedBuffer;
  glyphs?: SharedBuffer;
  pending?: ObjectPointer;
}

interface SurfaceTarget {
  surface: ObjectPointer;
  texture: ObjectPointer;
  pixels: Pointer;
  bytesPerRow: number;
  width: number;
  height: number;
}

function nsErrorText(errorPtr: bigint): string {
  if (!errorPtr) return "Unknown Metal error";
  const desc = get(errorPtr as unknown as ObjectPointer, selector("localizedDescription"));
  if (!desc) return "Unknown Metal error";
  const utf8 = get(desc, selector("UTF8String")) as Pointer | null;
  return utf8 ? new CString(utf8).toString() : "Unknown Metal error";
}

function buildPipeline(
  device: ObjectPointer,
  library: ObjectPointer,
  vertex: string,
  fragment: string,
  blend: boolean,
): ObjectPointer {
  const errOut = new BigUint64Array(1);
  const desc = get(getClass("MTLRenderPipelineDescriptor"), selector("new"))!;
  const vfn = getObject(library, selector("newFunctionWithName:"), nsString(vertex));
  const ffn = getObject(library, selector("newFunctionWithName:"), nsString(fragment));
  if (!vfn || !ffn) {
    run(desc, selector("release"));
    throw new Error(`Metal function not found: ${vertex} / ${fragment}`);
  }
  setObject(desc, selector("setVertexFunction:"), vfn);
  setObject(desc, selector("setFragmentFunction:"), ffn);
  const color = getAt(get(desc, selector("colorAttachments")), selector("objectAtIndexedSubscript:"), 0);
  setInteger(color, selector("setPixelFormat:"), BGRA8);
  if (blend) {
    setBool(color, selector("setBlendingEnabled:"), true);
    for (const part of ["RGB", "Alpha"]) {
      setInteger(color, selector(`setSource${part}BlendFactor:`), BLEND_ONE);
      setInteger(color, selector(`setDestination${part}BlendFactor:`), BLEND_ONE_MINUS_ALPHA);
    }
  }
  const state = makePipeline(device, selector("newRenderPipelineStateWithDescriptor:error:"), desc, errOut);
  run(vfn, selector("release"));
  run(ffn, selector("release"));
  run(desc, selector("release"));
  if (!state) throw new Error(`Metal pipeline error (${vertex}/${fragment}): ${nsErrorText(errOut[0]!)}`);
  return state;
}

export class MetalGlassRenderer {
  readonly device: ObjectPointer;
  readonly deviceName: string;
  readonly compileMs: number;
  private readonly queue: ObjectPointer;
  private readonly glassPipeline: ObjectPointer;
  private readonly boxPipeline: ObjectPointer;
  private readonly segmentPipeline: ObjectPointer;
  private readonly glyphPipeline: ObjectPointer;
  private readonly atlas: GlyphAtlas;
  private readonly slots: [FrameSlot, FrameSlot] = [{}, {}];
  private slotIndex = 0;
  private readonly sizeBuf = new Float32Array(2);

  private surfaces: SurfaceTarget[] = [];
  private shown: SurfaceTarget | undefined;
  private surfaceW = 0;
  private surfaceH = 0;
  private layer: ObjectPointer | undefined;

  constructor(layer?: ObjectPointer) {
    const t0 = performance.now();
    const device = metalLib.MTLCreateSystemDefaultDevice();
    if (!device) throw new Error("No Metal GPU device available on this Mac");
    this.device = device;
    this.layer = layer;
    if (layer) {
      withAutoreleasePool(() => setObject(layer, selector("setContentsGravity:"), nsString("topLeft")));
    }

    const { deviceName, glassPipeline, boxPipeline, segmentPipeline, glyphPipeline, queue } = withAutoreleasePool(() => {
      const nameObj = get(device, selector("name"));
      const utf8 = nameObj ? (get(nameObj, selector("UTF8String")) as Pointer | null) : null;
      const name = utf8 ? new CString(utf8).toString() : "Apple Metal";
      const errOut = new BigUint64Array(1);
      const library = compileLibrary(device, selector("newLibraryWithSource:options:error:"), nsString(GLASS_MSL_SHADERS), null, errOut);
      if (!library) {
        throw new Error(`Metal shader compile failed:\n${nsErrorText(errOut[0]!)}`);
      }
      try {
        return {
          deviceName: name,
          glassPipeline: buildPipeline(device, library, "glassVertex", "glassFragment", true),
          boxPipeline: buildPipeline(device, library, "hudBoxVertex", "hudBoxFragment", true),
          segmentPipeline: buildPipeline(device, library, "hudSegmentVertex", "hudSegmentFragment", true),
          glyphPipeline: buildPipeline(device, library, "hudGlyphVertex", "hudGlyphFragment", true),
          queue: get(device, selector("newCommandQueue"))!,
        };
      } finally {
        run(library, selector("release"));
      }
    });

    this.deviceName = deviceName;
    this.glassPipeline = glassPipeline;
    this.boxPipeline = boxPipeline;
    this.segmentPipeline = segmentPipeline;
    this.glyphPipeline = glyphPipeline;
    this.queue = queue;
    this.atlas = new GlyphAtlas(device);
    this.compileMs = performance.now() - t0;
  }

  private waitSlot(slot: FrameSlot): void {
    if (!slot.pending) return;
    run(slot.pending, selector("waitUntilCompleted"));
    run(slot.pending, selector("release"));
    slot.pending = undefined;
  }

  finish(): void {
    this.waitSlot(this.slots[0]);
    this.waitSlot(this.slots[1]);
  }

  private ensureRoom(existing: SharedBuffer | undefined, bytes: number): SharedBuffer {
    if (existing && existing.bytes >= bytes) return existing;
    if (existing) run(existing.buffer, selector("release"));
    const size = Math.max(65536, 2 ** Math.ceil(Math.log2(Math.max(1, bytes))));
    const buffer = makeBuffer(this.device, selector("newBufferWithLength:options:"), size, STORAGE_SHARED);
    if (!buffer) throw new Error(`Metal failed to allocate ${size} bytes`);
    const ab = toArrayBuffer(get(buffer, selector("contents")) as Pointer, 0, size);
    return { buffer, bytes: size, floats: new Float32Array(ab), uints: new Uint32Array(ab) };
  }

  private createSurface(width: number, height: number): SurfaceTarget {
    return withAutoreleasePool(() => {
      const props = get(getClass("NSMutableDictionary"), selector("dictionary"))!;
      const put = (key: string, val: number) =>
        setPair(props, selector("setObject:forKey:"), numberFrom(getClass("NSNumber"), selector("numberWithLongLong:"), val), nsString(key));
      put("IOSurfaceWidth", width);
      put("IOSurfaceHeight", height);
      put("IOSurfaceBytesPerElement", 4);
      put("IOSurfacePixelFormat", PIXEL_FORMAT_BGRA);
      const surface = ioSurface.IOSurfaceCreate(props);
      if (!surface) throw new Error(`IOSurfaceCreate failed for ${width}x${height}`);
      const space = cg.CGColorSpaceCopyPropertyList(srgb());
      ioSurface.IOSurfaceSetValue(surface, nsString("IOSurfaceColorSpace"), space);
      get(space, selector("autorelease"));
      const pixels = ioSurface.IOSurfaceGetBaseAddress(surface) as Pointer;
      const bytesPerRow = Number(ioSurface.IOSurfaceGetBytesPerRow(surface));

      const desc = describeTexture(
        getClass("MTLTextureDescriptor"),
        selector("texture2DDescriptorWithPixelFormat:width:height:mipmapped:"),
        BGRA8,
        width,
        height,
        false,
      )!;
      setInteger(desc, selector("setUsage:"), USAGE_RENDER_TARGET | USAGE_SHADER_READ);
      setInteger(desc, selector("setStorageMode:"), STORAGE_SHARED);
      const texture = makeTexture(this.device, selector("newTextureWithDescriptor:iosurface:plane:"), desc, surface, 0);
      if (!texture) throw new Error("Metal failed to wrap IOSurface as texture");
      return { surface, texture, pixels, bytesPerRow, width, height };
    });
  }

  private acquireSurface(pixelW: number, pixelH: number): SurfaceTarget | undefined {
    if (pixelW !== this.surfaceW || pixelH !== this.surfaceH) {
      this.finish();
      for (const s of this.surfaces) {
        run(s.texture, selector("release"));
        run(s.surface, selector("release"));
      }
      this.surfaces = [];
      this.shown = undefined;
      this.surfaceW = pixelW;
      this.surfaceH = pixelH;
    }
    const found = this.surfaces.find((s) => s !== this.shown && !ioSurface.IOSurfaceIsInUse(s.surface));
    if (found) return found;
    if (this.surfaces.length >= MAX_SURFACES) {
      // Offscreen or all busy: reuse oldest if no layer
      if (!this.layer && this.surfaces[0]) return this.surfaces[0];
      return undefined;
    }
    const created = this.createSurface(pixelW, pixelH);
    this.surfaces.push(created);
    return created;
  }

  private packBoxes(shared: SharedBuffer, byteOffset: number, list: readonly HudRect[], pixelW: number, pixelH: number, scale: number): void {
    const { floats, uints } = shared;
    let word = byteOffset >> 2;
    for (let i = 0; i < list.length; i++) {
      const b = list[i]!;
      const x0 = b.x * scale;
      const y0 = b.y * scale;
      const x1 = (b.x + b.w) * scale;
      const y1 = (b.y + b.h) * scale;
      const cx0 = b.clip ? b.clip.x * scale : 0;
      const cy0 = b.clip ? b.clip.y * scale : 0;
      const cx1 = b.clip ? (b.clip.x + b.clip.w) * scale : pixelW;
      const cy1 = b.clip ? (b.clip.y + b.clip.h) * scale : pixelH;
      floats[word] = x0;
      floats[word + 1] = y0;
      floats[word + 2] = x1;
      floats[word + 3] = y1;
      floats[word + 4] = cx0;
      floats[word + 5] = cy0;
      floats[word + 6] = cx1;
      floats[word + 7] = cy1;
      floats[word + 8] = (b.radius ?? 0) * scale;
      floats[word + 9] = (b.borderWidth ?? 1) * scale;
      uints[word + 10] = b.color;
      uints[word + 11] = b.color2 ?? b.color;
      uints[word + 12] = b.borderColor ?? 0xffffff;
      floats[word + 13] = b.alpha ?? 1;
      floats[word + 14] = b.borderAlpha ?? 0;
      uints[word + 15] = (b.borderAlpha && b.borderAlpha > 0 ? 1 : 0) | (b.swatch ? 2 : 0);
      word += BOX_WORDS;
    }
  }

  /** Renders one full frame (glass + HUD) in a single Metal pass. Returns false if swapchain surfaces are all busy. */
  render(input: RenderFrameInput): boolean {
    const pixelW = Math.max(1, Math.round(input.width * input.scale));
    const pixelH = Math.max(1, Math.round(input.height * input.scale));
    const target = this.acquireSurface(pixelW, pixelH);
    if (!target) return false;

    const slot = this.slots[this.slotIndex]!;
    this.slotIndex ^= 1;
    this.waitSlot(slot);

    const glassCount = input.glassCount;
    const underBoxes = input.underBoxes ?? [];
    const overBoxes = input.overBoxes ?? [];
    const segments = input.segments ?? [];
    const texts = input.texts ?? [];

    // 1. Upload glass instance floats into Metal shared buffer
    let glassShared: SharedBuffer | undefined;
    if (glassCount > 0) {
      const glassBytes = glassCount * stride * 4;
      glassShared = slot.glass = this.ensureRoom(slot.glass, glassBytes);
      glassShared.floats.set(input.glassData.subarray(0, glassCount * stride), 0);
    }

    // 2. Pack under-boxes + over-boxes with 256-byte offset alignment
    const underBytes = align(underBoxes.length * BOX_WORDS * 4);
    const overOffset = underBytes;
    const totalBoxBytes = overOffset + overBoxes.length * BOX_WORDS * 4;
    let boxShared: SharedBuffer | undefined;
    if (totalBoxBytes > 0) {
      boxShared = slot.boxes = this.ensureRoom(slot.boxes, totalBoxBytes);
      if (underBoxes.length > 0) this.packBoxes(boxShared, 0, underBoxes, pixelW, pixelH, input.scale);
      if (overBoxes.length > 0) this.packBoxes(boxShared, overOffset, overBoxes, pixelW, pixelH, input.scale);
    }

    // 3. Pack anti-aliased vector icon segments
    let segShared: SharedBuffer | undefined;
    if (segments.length > 0) {
      segShared = slot.segments = this.ensureRoom(slot.segments, segments.length * SEG_WORDS * 4);
      const { floats, uints } = segShared;
      for (let i = 0; i < segments.length; i++) {
        const s = segments[i]!;
        const w = i * SEG_WORDS;
        floats[w] = s.x1 * input.scale;
        floats[w + 1] = s.y1 * input.scale;
        floats[w + 2] = s.x2 * input.scale;
        floats[w + 3] = s.y2 * input.scale;
        floats[w + 4] = s.stroke * input.scale;
        uints[w + 5] = s.color;
        floats[w + 6] = s.alpha ?? 1;
        uints[w + 7] = 0;
      }
    }

    // 4. Shape & pack CoreText glyph atlas quads
    let glyphCount = 0;
    let glyphShared: SharedBuffer | undefined;
    if (texts.length > 0) {
      const shaped: Array<{ text: HudText; glyphs: NonNullable<ReturnType<GlyphAtlas["layout"]>> }> = [];
      let totalGlyphs = 0;
      for (const item of texts) {
        if (!item.text) continue;
        const laid = this.atlas.layout(
          { x: item.x, y: item.y, text: item.text, size: item.size, bold: Boolean(item.bold), mono: Boolean(item.mono), color: item.color },
          input.scale,
          true,
        );
        if (laid && laid.length > 0) {
          shaped.push({ text: item, glyphs: laid });
          totalGlyphs += laid.length;
        }
      }
      if (totalGlyphs > 0) {
        glyphShared = slot.glyphs = this.ensureRoom(slot.glyphs, totalGlyphs * GLYPH_WORDS * 4);
        const { floats, uints } = glyphShared;
        for (const { text: item, glyphs } of shaped) {
          const cx0 = item.clip ? item.clip.x * input.scale : 0;
          const cy0 = item.clip ? item.clip.y * input.scale : 0;
          const cx1 = item.clip ? (item.clip.x + item.clip.w) * input.scale : pixelW;
          const cy1 = item.clip ? (item.clip.y + item.clip.h) * input.scale : pixelH;
          const txPx = Math.round(item.x * input.scale);
          const alpha = item.alpha ?? 1;
          for (let i = 0; i < glyphs.length; i++) {
            const sg = glyphs[i]!;
            const g = sg.glyph;
            const gx0 = txPx + sg.px + g.ox;
            const gy0 = Math.round((item.y + sg.baseline) * input.scale) - g.top;
            const gx1 = gx0 + g.w;
            const gy1 = gy0 + g.h;
            if (gx1 <= cx0 || gx0 >= cx1 || gy1 <= cy0 || gy0 >= cy1) continue;
            const w = glyphCount * GLYPH_WORDS;
            floats[w] = gx0;
            floats[w + 1] = gy0;
            floats[w + 2] = gx1;
            floats[w + 3] = gy1;
            floats[w + 4] = cx0;
            floats[w + 5] = cy0;
            floats[w + 6] = cx1;
            floats[w + 7] = cy1;
            floats[w + 8] = g.ax;
            floats[w + 9] = g.ay;
            uints[w + 10] = item.color;
            floats[w + 11] = alpha;
            glyphCount++;
          }
        }
      }
    }

    this.sizeBuf[0] = pixelW;
    this.sizeBuf[1] = pixelH;
    const clear = input.clearRgba ?? [14 / 255, 16 / 255, 20 / 255, 1];

    withAutoreleasePool(() => {
      const pass = get(getClass("MTLRenderPassDescriptor"), selector("renderPassDescriptor"))!;
      const att = getAt(get(pass, selector("colorAttachments")), selector("objectAtIndexedSubscript:"), 0);
      setObject(att, selector("setTexture:"), target.texture);
      setInteger(att, selector("setLoadAction:"), LOAD_CLEAR);
      setInteger(att, selector("setStoreAction:"), STORE);
      setClearColor(att, selector("setClearColor:"), clear[0], clear[1], clear[2], clear[3]);

      const cmd = get(this.queue, selector("commandBuffer"))!;
      const enc = getObject(cmd, selector("renderCommandEncoderWithDescriptor:"), pass)!;

      // Under-glass HUD boxes
      if (underBoxes.length > 0 && boxShared) {
        setObject(enc, selector("setRenderPipelineState:"), this.boxPipeline);
        setBuffer(enc, selector("setVertexBuffer:offset:atIndex:"), boxShared.buffer, 0, 0);
        setBuffer(enc, selector("setFragmentBuffer:offset:atIndex:"), boxShared.buffer, 0, 0);
        setBytes(enc, selector("setVertexBytes:length:atIndex:"), this.sizeBuf, 8, 1);
        drawInstances(enc, selector("drawPrimitives:vertexStart:vertexCount:instanceCount:"), TRIANGLE_STRIP, 0, 4, underBoxes.length);
      }

      // Single instanced draw for ALL visible melted-glass views
      if (glassCount > 0 && glassShared) {
        setObject(enc, selector("setRenderPipelineState:"), this.glassPipeline);
        setBuffer(enc, selector("setVertexBuffer:offset:atIndex:"), glassShared.buffer, 0, 0);
        setBuffer(enc, selector("setFragmentBuffer:offset:atIndex:"), glassShared.buffer, 0, 0);
        drawInstances(enc, selector("drawPrimitives:vertexStart:vertexCount:instanceCount:"), TRIANGLE_STRIP, 0, 4, glassCount);
      }

      // Over-glass HUD pills, swatches, switches
      if (overBoxes.length > 0 && boxShared) {
        setObject(enc, selector("setRenderPipelineState:"), this.boxPipeline);
        setBuffer(enc, selector("setVertexBuffer:offset:atIndex:"), boxShared.buffer, overOffset, 0);
        setBuffer(enc, selector("setFragmentBuffer:offset:atIndex:"), boxShared.buffer, overOffset, 0);
        setBytes(enc, selector("setVertexBytes:length:atIndex:"), this.sizeBuf, 8, 1);
        drawInstances(enc, selector("drawPrimitives:vertexStart:vertexCount:instanceCount:"), TRIANGLE_STRIP, 0, 4, overBoxes.length);
      }

      // Crisp anti-aliased vector icon segments
      if (segments.length > 0 && segShared) {
        setObject(enc, selector("setRenderPipelineState:"), this.segmentPipeline);
        setBuffer(enc, selector("setVertexBuffer:offset:atIndex:"), segShared.buffer, 0, 0);
        setBytes(enc, selector("setVertexBytes:length:atIndex:"), this.sizeBuf, 8, 1);
        drawInstances(enc, selector("drawPrimitives:vertexStart:vertexCount:instanceCount:"), TRIANGLE_STRIP, 0, 4, segments.length);
      }

      // CoreText glyph atlas text
      if (glyphCount > 0 && glyphShared) {
        setObject(enc, selector("setRenderPipelineState:"), this.glyphPipeline);
        setBuffer(enc, selector("setVertexBuffer:offset:atIndex:"), glyphShared.buffer, 0, 0);
        setBytes(enc, selector("setVertexBytes:length:atIndex:"), this.sizeBuf, 8, 1);
        setFragmentTexture(enc, selector("setFragmentTexture:atIndex:"), this.atlas.texture, 0);
        drawInstances(enc, selector("drawPrimitives:vertexStart:vertexCount:instanceCount:"), TRIANGLE_STRIP, 0, 4, glyphCount);
      }

      run(enc, selector("endEncoding"));
      run(cmd, selector("commit"));
      if (input.wait) {
        run(cmd, selector("waitUntilCompleted"));
      } else {
        run(cmd, selector("retain"));
        slot.pending = cmd;
        run(cmd, selector("waitUntilScheduled"));
      }

      this.shown = target;
      if (this.layer) {
        const tx = getClass("CATransaction");
        run(tx, selector("begin"));
        setBool(tx, selector("setDisableActions:"), true);
        setNumber(this.layer, selector("setContentsScale:"), input.scale);
        setObject(this.layer, selector("setContents:"), target.surface);
        run(tx, selector("commit"));
        run(tx, selector("flush"));
      }
    });

    return true;
  }

  /** Reads back the latest rendered BGRA pixels (for tests and PNG export). */
  readPixels(): { width: number; height: number; bytesPerRow: number; bgra: Uint8Array } {
    this.finish();
    const target = this.shown;
    if (!target) throw new Error("No rendered frame to read");
    ioSurface.IOSurfaceLock(target.surface, 1, null);
    try {
      const total = target.bytesPerRow * target.height;
      const copy = new Uint8Array(total);
      copy.set(new Uint8Array(toArrayBuffer(target.pixels, 0, total)));
      return { width: target.width, height: target.height, bytesPerRow: target.bytesPerRow, bgra: copy };
    } finally {
      ioSurface.IOSurfaceUnlock(target.surface, 1, null);
    }
  }

  /** Encodes the latest rendered Metal surface directly to a PNG file via ImageIO. */
  async savePng(path: string): Promise<void> {
    this.finish();
    const target = this.shown;
    if (!target) throw new Error("No rendered frame to save");
    const pngBytes = withAutoreleasePool(() => {
      ioSurface.IOSurfaceLock(target.surface, 1, null);
      try {
        const ctx = cg.CGBitmapContextCreate(
          target.pixels,
          BigInt(target.width),
          BigInt(target.height),
          8n,
          BigInt(target.bytesPerRow),
          srgb(),
          ALPHA_PREMUL_FIRST | BYTE_ORDER_32_LITTLE,
        );
        if (!ctx) throw new Error("CGBitmapContextCreate failed");
        const img = cg.CGBitmapContextCreateImage(ctx);
        cg.CGContextRelease(ctx);
        if (!img) throw new Error("CGBitmapContextCreateImage failed");
        const data = get(getClass("NSMutableData"), selector("data"))!;
        const dest = imageIO.CGImageDestinationCreateWithData(data, nsString("public.png"), 1n, null);
        if (!dest) {
          cg.CGImageRelease(img);
          throw new Error("CGImageDestinationCreateWithData failed");
        }
        imageIO.CGImageDestinationAddImage(dest, img, null);
        imageIO.CGImageDestinationFinalize(dest);
        cg.CGImageRelease(img);
        run(dest as unknown as ObjectPointer, selector("release"));
        const len = Number(getLength(data, selector("length")));
        const ptr = get(data, selector("bytes")) as Pointer;
        const out = new Uint8Array(len);
        out.set(new Uint8Array(toArrayBuffer(ptr, 0, len)));
        return out;
      } finally {
        ioSurface.IOSurfaceUnlock(target.surface, 1, null);
      }
    });
    await Bun.write(path, pngBytes);
  }

  dispose(): void {
    withAutoreleasePool(() => {
      this.finish();
      for (const slot of this.slots) {
        for (const buf of [slot.glass, slot.boxes, slot.segments, slot.glyphs]) {
          if (buf) run(buf.buffer, selector("release"));
        }
      }
      for (const s of this.surfaces) {
        run(s.texture, selector("release"));
        run(s.surface, selector("release"));
      }
      this.surfaces = [];
      this.atlas.release();
      run(this.glassPipeline, selector("release"));
      run(this.boxPipeline, selector("release"));
      run(this.segmentPipeline, selector("release"));
      run(this.glyphPipeline, selector("release"));
      run(this.queue, selector("release"));
    });
  }
}
