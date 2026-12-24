// Minimal CoreGraphics/AppKit color helpers for native macOS Metal + NSWindow.
import { dlopen } from "bun:ffi";
import { getClass, kept, loadFramework, message, nsString, selector, type ObjectPointer } from "./objc";

loadFramework("AppKit", "NSBeep");

const { symbols: cg } = dlopen("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics", {
  CGColorSpaceCreateWithName: { args: ["ptr"], returns: "ptr" },
});

const getColor = message({ args: ["ptr", "ptr", "f64", "f64", "f64", "f64"], returns: "ptr" });

export const nsColor = kept((rgb: number) => {
  const channel = (shift: number) => ((rgb >> shift) & 0xff) / 255;
  return getColor(getClass("NSColor"), selector("colorWithSRGBRed:green:blue:alpha:"), channel(16), channel(8), channel(0), 1)!;
});

const colorSpaces = kept((name: string) => cg.CGColorSpaceCreateWithName(nsString(name))!);
export const srgb = (): ObjectPointer => colorSpaces("kCGColorSpaceSRGB");
