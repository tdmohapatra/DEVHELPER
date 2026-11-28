export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RgbColor | null {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

export function relativeLuminance({ r, g, b }: RgbColor): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function wcagContrastRatio(fgHex: string, bgHex: string): {
  ratio: number;
  aaNormal: boolean;
  aaaNormal: boolean;
  aaLarge: boolean;
  aaaLarge: boolean;
} | null {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaaNormal: ratio >= 7,
    aaLarge: ratio >= 3,
    aaaLarge: ratio >= 4.5,
  };
}

export function generateTailwindScale(baseHex: string): { shade: number; hex: string }[] {
  const rgb = hexToRgb(baseHex) ?? { r: 59, g: 130, b: 246 };
  const stops: { shade: number; mixWhite: number; mixBlack: number }[] = [
    { shade: 50, mixWhite: 0.92, mixBlack: 0 },
    { shade: 100, mixWhite: 0.82, mixBlack: 0 },
    { shade: 200, mixWhite: 0.65, mixBlack: 0 },
    { shade: 300, mixWhite: 0.45, mixBlack: 0 },
    { shade: 400, mixWhite: 0.22, mixBlack: 0 },
    { shade: 500, mixWhite: 0, mixBlack: 0 },
    { shade: 600, mixWhite: 0, mixBlack: 0.16 },
    { shade: 700, mixWhite: 0, mixBlack: 0.34 },
    { shade: 800, mixWhite: 0, mixBlack: 0.52 },
    { shade: 900, mixWhite: 0, mixBlack: 0.68 },
    { shade: 950, mixWhite: 0, mixBlack: 0.82 },
  ];

  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return stops.map(({ shade, mixWhite, mixBlack }) => {
    const r = rgb.r * (1 - mixWhite - mixBlack) + 255 * mixWhite;
    const g = rgb.g * (1 - mixWhite - mixBlack) + 255 * mixWhite;
    const b = rgb.b * (1 - mixWhite - mixBlack) + 255 * mixWhite;
    return { shade, hex: `#${toHex(r)}${toHex(g)}${toHex(b)}` };
  });
}

export function optimizeSvg(rawSvg: string): { optimized: string; savedBytes: number } {
  const before = new Blob([rawSvg]).size;
  const optimized = rawSvg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/>\s+</g, "><")
    .trim();
  const after = new Blob([optimized]).size;
  return { optimized, savedBytes: Math.max(0, before - after) };
}
