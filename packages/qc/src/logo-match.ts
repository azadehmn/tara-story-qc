/// <reference path="./pngjs.d.ts" />
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

export type LogoTone = "light" | "dark" | "badge";

export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface LogoMatch {
  name: string;
  tone: LogoTone;
  score: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Template {
  name: string;
  tone: LogoTone;
  image: Raster;
}

const SEARCH_WIDTH = 220;
const MATCH_THRESHOLD = 0.72;
const CANDIDATE_THRESHOLD = 0.6;
const COLOR_LIMIT = 42;
const COARSE_COLOR_LIMIT = 60;
const here = path.dirname(fileURLToPath(import.meta.url));
const LOGO_DIR = path.resolve(here, "../assets/tara-logos");

function toneOf(name: string): LogoTone {
  if (name.includes("one color")) {
    return "light";
  }
  if (name.startsWith("T")) {
    return "badge";
  }
  return "dark";
}

function loadTemplates(): Template[] {
  return readdirSync(LOGO_DIR)
    .filter((name) => name.toLowerCase().endsWith(".png"))
    .sort()
    .map((name) => {
      const png = PNG.sync.read(readFileSync(path.join(LOGO_DIR, name)));
      return {
        name,
        tone: toneOf(name),
        image: { width: png.width, height: png.height, data: new Uint8Array(png.data) },
      };
    });
}

let cachedTemplates: Template[] | null = null;

function templates(): Template[] {
  cachedTemplates ??= loadTemplates();
  return cachedTemplates;
}

export function decodeJpeg(bytes: Uint8Array): Raster | null {
  try {
    const decoded = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      tolerantDecoding: true,
      maxResolutionInMP: 20,
    });
    if (!decoded.width || !decoded.height) {
      return null;
    }
    return { width: decoded.width, height: decoded.height, data: decoded.data };
  } catch {
    return null;
  }
}

function resize(src: Raster, width: number, height: number): Raster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const sy = ((y + 0.5) * src.height) / height - 0.5;
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(src.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x += 1) {
      const sx = ((x + 0.5) * src.width) / width - 0.5;
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(src.width - 1, x0 + 1);
      const fx = sx - x0;
      const dest = (y * width + x) * 4;
      for (let c = 0; c < 4; c += 1) {
        const p00 = src.data[(y0 * src.width + x0) * 4 + c] ?? 0;
        const p10 = src.data[(y0 * src.width + x1) * 4 + c] ?? 0;
        const p01 = src.data[(y1 * src.width + x0) * 4 + c] ?? 0;
        const p11 = src.data[(y1 * src.width + x1) * 4 + c] ?? 0;
        const top = p00 + (p10 - p00) * fx;
        const bottom = p01 + (p11 - p01) * fx;
        data[dest + c] = Math.round(top + (bottom - top) * fy);
      }
    }
  }
  return { width, height, data };
}

function cropAlpha(src: Raster): Raster {
  let minX = src.width;
  let minY = src.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      if ((src.data[(y * src.width + x) * 4 + 3] ?? 0) > 50) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return src;
  }
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const srcOff = ((minY + y) * src.width + minX) * 4;
    data.set(src.data.subarray(srcOff, srcOff + width * 4), y * width * 4);
  }
  return { width, height, data };
}

function inkError(banner: Raster, tmpl: Raster, x: number, y: number, pixelStep = 1): number {
  let n = 0;
  let err = 0;
  for (let ty = 0; ty < tmpl.height; ty += pixelStep) {
    for (let tx = 0; tx < tmpl.width; tx += pixelStep) {
      const ti = (ty * tmpl.width + tx) * 4;
      if ((tmpl.data[ti + 3] ?? 0) < 50) {
        continue;
      }
      const bi = ((y + ty) * banner.width + (x + tx)) * 4;
      err +=
        (Math.abs((banner.data[bi] ?? 0) - (tmpl.data[ti] ?? 0)) +
          Math.abs((banner.data[bi + 1] ?? 0) - (tmpl.data[ti + 1] ?? 0)) +
          Math.abs((banner.data[bi + 2] ?? 0) - (tmpl.data[ti + 2] ?? 0))) /
        3;
      n += 1;
    }
  }
  return n ? err / n : 999;
}

function scoreAt(banner: Raster, tmpl: Raster, tone: LogoTone, x: number, y: number, pixelStep = 1): number {
  let n = 0;
  let sumA = 0;
  let sumB = 0;
  let sumAA = 0;
  let sumBB = 0;
  let sumAB = 0;
  const light = tone === "light";
  for (let ty = 0; ty < tmpl.height; ty += pixelStep) {
    for (let tx = 0; tx < tmpl.width; tx += pixelStep) {
      const ti = (ty * tmpl.width + tx) * 4;
      const alpha = tmpl.data[ti + 3] ?? 0;
      if (!light && alpha < 50) {
        continue;
      }
      const bi = ((y + ty) * banner.width + (x + tx)) * 4;
      if (light) {
        const a =
          0.2126 * (banner.data[bi] ?? 0) +
          0.7152 * (banner.data[bi + 1] ?? 0) +
          0.0722 * (banner.data[bi + 2] ?? 0);
        const b = alpha;
        n += 1;
        sumA += a;
        sumB += b;
        sumAA += a * a;
        sumBB += b * b;
        sumAB += a * b;
      } else {
        for (let c = 0; c < 3; c += 1) {
          const a = banner.data[bi + c] ?? 0;
          const b = tmpl.data[ti + c] ?? 0;
          n += 1;
          sumA += a;
          sumB += b;
          sumAA += a * a;
          sumBB += b * b;
          sumAB += a * b;
        }
      }
    }
  }
  if (n < 12) {
    return -1;
  }
  const num = sumAB - (sumA * sumB) / n;
  const denA = sumAA - (sumA * sumA) / n;
  const denB = sumBB - (sumB * sumB) / n;
  const den = Math.sqrt(Math.max(0, denA) * Math.max(0, denB));
  return den < 1e-6 ? -1 : num / den;
}

function considerMatch(
  banner: Raster,
  tmpl: Raster,
  template: Template,
  x: number,
  y: number,
  best: LogoMatch | null,
  minScore: number,
  pixelStep: number,
): LogoMatch | null {
  if (pixelStep > 1 && inkError(banner, tmpl, x, y, 3) > COARSE_COLOR_LIMIT) {
    return best;
  }
  const score = scoreAt(banner, tmpl, template.tone, x, y, pixelStep);
  if (score < minScore || (best && score <= best.score)) {
    return best;
  }
  if (inkError(banner, tmpl, x, y) > COLOR_LIMIT) {
    return best;
  }
  return {
    name: template.name,
    tone: template.tone,
    score,
    x,
    y,
    width: tmpl.width,
    height: tmpl.height,
  };
}

function searchWidth(
  banner: Raster,
  template: Template,
  width: number,
  best: LogoMatch | null,
  minScore: number,
  pixelStep: number,
): LogoMatch | null {
  const height = Math.max(16, Math.round((width * template.image.height) / template.image.width));
  if (width >= banner.width || height >= banner.height) {
    return best;
  }
  const tmpl = cropAlpha(resize(template.image, width, height));
  if (tmpl.width >= banner.width || tmpl.height >= banner.height) {
    return best;
  }
  const stride = pixelStep > 1 ? 2 : 1;
  let scaleBest: LogoMatch | null = null;
  for (let y = 0; y <= banner.height - tmpl.height; y += stride) {
    for (let x = 0; x <= banner.width - tmpl.width; x += stride) {
      scaleBest = considerMatch(banner, tmpl, template, x, y, scaleBest, minScore, pixelStep);
    }
  }
  if (!scaleBest) {
    return best;
  }
  const x0 = Math.max(0, scaleBest.x - stride);
  const y0 = Math.max(0, scaleBest.y - stride);
  const x1 = Math.min(banner.width - tmpl.width, scaleBest.x + stride);
  const y1 = Math.min(banner.height - tmpl.height, scaleBest.y + stride);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      scaleBest = considerMatch(banner, tmpl, template, x, y, scaleBest, minScore, 1);
    }
  }
  if (!best || scaleBest.score > best.score) {
    return scaleBest;
  }
  return best;
}

function searchTemplate(banner: Raster, template: Template): LogoMatch | null {
  let best: LogoMatch | null = null;
  let bestWidth = 0;
  const minWidth = Math.max(16, Math.round(banner.width * 0.08));
  const maxWidth = Math.min(banner.width - 1, Math.round(banner.width * 0.42));
  const widthStep = 2;
  const remember = (width: number, match: LogoMatch | null) => {
    if (match && (!best || match.score > best.score)) {
      best = match;
      bestWidth = width;
    }
  };
  for (let width = minWidth; width <= maxWidth; width += widthStep) {
    remember(width, searchWidth(banner, template, width, null, CANDIDATE_THRESHOLD, 2));
  }
  if (best) {
    for (let width = bestWidth - 2; width <= bestWidth + 2; width += 1) {
      if (width >= minWidth && width <= maxWidth) {
        remember(width, searchWidth(banner, template, width, null, CANDIDATE_THRESHOLD, 1));
      }
    }
  }
  return best && best.score >= MATCH_THRESHOLD ? best : null;
}

export function findTaraLogo(banner: Raster): LogoMatch | null {
  const scale = SEARCH_WIDTH / banner.width;
  const small = resize(banner, SEARCH_WIDTH, Math.max(1, Math.round(banner.height * scale)));
  let best: LogoMatch | null = null;
  for (const template of templates()) {
    const match = searchTemplate(small, template);
    if (match && (!best || match.score > best.score)) {
      best = match;
    }
  }
  if (!best || best.score < MATCH_THRESHOLD) {
    return null;
  }
  const inv = 1 / scale;
  return {
    ...best,
    x: Math.round(best.x * inv),
    y: Math.round(best.y * inv),
    width: Math.round(best.width * inv),
    height: Math.round(best.height * inv),
  };
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function templateMask(match: LogoMatch): Raster | null {
  const template = templates().find((item) => item.name === match.name);
  if (!template) {
    return null;
  }
  return cropAlpha(resize(template.image, match.width, match.height));
}

export function contrastAgainstBanner(banner: Raster, match: LogoMatch): {
  background: number;
  ratio: number;
  darkBanner: boolean;
} {
  const mask = templateMask(match);
  const pad = Math.max(6, Math.round(Math.min(match.width, match.height) * 0.18));
  const x0 = Math.max(0, match.x - pad);
  const y0 = Math.max(0, match.y - pad);
  const x1 = Math.min(banner.width, match.x + match.width + pad);
  const y1 = Math.min(banner.height, match.y + match.height + pad);
  let bgSum = 0;
  let bgCount = 0;
  let logoSum = 0;
  let logoCount = 0;
  const logoValues: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * banner.width + x) * 4;
      const L = luminance(banner.data[i] ?? 0, banner.data[i + 1] ?? 0, banner.data[i + 2] ?? 0);
      const mx = x - match.x;
      const my = y - match.y;
      const opaque =
        mask &&
        mx >= 0 &&
        my >= 0 &&
        mx < mask.width &&
        my < mask.height &&
        (mask.data[(my * mask.width + mx) * 4 + 3] ?? 0) > 50;
      if (opaque) {
        logoSum += L;
        logoCount += 1;
        logoValues.push(L);
      } else {
        bgSum += L;
        bgCount += 1;
      }
    }
  }
  const background = bgCount ? bgSum / bgCount : 0.5;
  let logo = logoCount ? logoSum / logoCount : background;
  if (match.tone === "badge" && logoValues.length) {
    logoValues.sort((a, b) => a - b);
    const index = background >= 0.42 ? Math.floor(logoValues.length * 0.2) : Math.floor(logoValues.length * 0.8);
    logo = logoValues[Math.min(logoValues.length - 1, index)] ?? logo;
  }
  const lighter = Math.max(background, logo);
  const darker = Math.min(background, logo);
  return {
    background,
    ratio: (lighter + 0.05) / (darker + 0.05),
    darkBanner: background < 0.42,
  };
}

export function contrastPasses(match: LogoMatch, measured: { ratio: number; darkBanner: boolean }): boolean {
  if (measured.ratio < 1.8) {
    return false;
  }
  return measured.ratio >= 2.2 || match.tone === "badge";
}
