import type { LogoMatch, Raster } from "./logo-match.ts";

export interface LogoBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const SEARCH_WIDTH = 160;

function sampleGray(src: Raster, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(src.height - 1, Math.floor(((y + 0.5) * src.height) / height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(src.width - 1, Math.floor(((x + 0.5) * src.width) / width));
      const i = (sy * src.width + sx) * 4;
      gray[y * width + x] =
        0.299 * (src.data[i] ?? 0) + 0.587 * (src.data[i + 1] ?? 0) + 0.114 * (src.data[i + 2] ?? 0);
    }
  }
  return gray;
}

/**
 * Merchant logos are not on file, so any compact mark other than the matched
 * Tara logo is treated as the merchant logo.
 */
export function findOtherLogo(banner: Raster, tara: LogoMatch | null): LogoBox | null {
  const width = SEARCH_WIDTH;
  const height = Math.max(1, Math.round((banner.height * width) / banner.width));
  const gray = sampleGray(banner, width, height);
  const edge = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const gx = Math.abs((gray[y * width + x + 1] ?? 0) - (gray[y * width + x - 1] ?? 0));
      const gy = Math.abs((gray[(y + 1) * width + x] ?? 0) - (gray[(y - 1) * width + x] ?? 0));
      edge[y * width + x] = gx + gy > 42 ? 1 : 0;
    }
  }

  const scale = width / banner.width;
  const mask = tara
    ? {
        x0: Math.max(0, Math.floor(tara.x * scale) - 4),
        y0: Math.max(0, Math.floor(tara.y * scale) - 4),
        x1: Math.min(width - 1, Math.ceil((tara.x + tara.width) * scale) + 4),
        y1: Math.min(height - 1, Math.ceil((tara.y + tara.height) * scale) + 4),
      }
    : null;

  let best: { box: LogoBox; score: number } | null = null;
  for (const size of [16, 22, 28, 36, 46]) {
    for (let y = 0; y <= height - size; y += 3) {
      for (let x = 0; x <= width - size; x += 3) {
        if (mask && x < mask.x1 && x + size > mask.x0 && y < mask.y1 && y + size > mask.y0) {
          continue;
        }
        let sum = 0;
        let sum2 = 0;
        let edges = 0;
        let border = 0;
        let borderN = 0;
        let n = 0;
        for (let yy = y; yy < y + size; yy += 1) {
          for (let xx = x; xx < x + size; xx += 1) {
            const value = gray[yy * width + xx] ?? 0;
            sum += value;
            sum2 += value * value;
            n += 1;
            const onBorder = xx === x || yy === y || xx === x + size - 1 || yy === y + size - 1;
            if (edge[yy * width + xx]) {
              edges += 1;
              if (onBorder) {
                border += 1;
              }
            }
            if (onBorder) {
              borderN += 1;
            }
          }
        }
        const variance = sum2 / n - (sum / n) ** 2;
        const edgeRatio = edges / n;
        const borderRatio = border / Math.max(1, borderN);
        if (variance < 900 || edgeRatio < 0.1 || edgeRatio > 0.62 || borderRatio < 0.08) {
          continue;
        }
        let outside = 0;
        let outsideN = 0;
        for (let yy = Math.max(0, y - 3); yy < Math.min(height, y + size + 3); yy += 1) {
          for (let xx = Math.max(0, x - 3); xx < Math.min(width, x + size + 3); xx += 1) {
            if (xx >= x && xx < x + size && yy >= y && yy < y + size) {
              continue;
            }
            outside += gray[yy * width + xx] ?? 0;
            outsideN += 1;
          }
        }
        const delta = Math.abs(sum / n - outside / Math.max(1, outsideN));
        if (delta < 8 && borderRatio < 0.18) {
          continue;
        }
        const score = variance / 1000 + edgeRatio + borderRatio + delta / 40;
        if (!best || score > best.score) {
          const inv = banner.width / width;
          best = {
            score,
            box: {
              x: Math.round(x * inv),
              y: Math.round(y * inv),
              width: Math.round(size * inv),
              height: Math.round(size * inv),
            },
          };
        }
      }
    }
  }
  return best?.box ?? null;
}
