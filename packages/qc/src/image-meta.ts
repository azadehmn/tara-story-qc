export type ImageFormat = "jpeg" | "png" | "webp" | "gif" | "unknown";

export interface ImageMeta {
  format: ImageFormat;
  width: number | null;
  height: number | null;
}

const JPEG_SOF = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let i = 2;
  while (i + 8 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === undefined) {
      return null;
    }
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0x01 || marker === 0x00) {
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) {
      return null;
    }
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (JPEG_SOF.has(marker) && i + 8 < bytes.length) {
      const height = (bytes[i + 5]! << 8) | bytes[i + 6]!;
      const width = (bytes[i + 7]! << 8) | bytes[i + 8]!;
      return { width, height };
    }
    if (length < 2) {
      return null;
    }
    i += 2 + length;
  }
  return null;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) {
    return null;
  }
  const width =
    (bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!;
  const height =
    (bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!;
  return { width, height };
}

export function inspectImage(bytes: Uint8Array): ImageMeta {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const size = jpegDimensions(bytes);
    return { format: "jpeg", width: size?.width ?? null, height: size?.height ?? null };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const size = pngDimensions(bytes);
    return { format: "png", width: size?.width ?? null, height: size?.height ?? null };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { format: "webp", width: null, height: null };
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return { format: "gif", width: null, height: null };
  }
  return { format: "unknown", width: null, height: null };
}

export const MAX_FILE_BYTES = 1_000_000;
export const REQUIRED_WIDTH = 1080;
export const REQUIRED_HEIGHT = 1920;
