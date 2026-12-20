/** Minimal SOF0 JPEG whose declared size is `width` × `height`. Used by tests and local demo seed. */
export function jpegWithSize(width: number, height: number, extraBytes = 0): Uint8Array {
  const sof = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00, 0xff, 0xd9,
  ]);
  if (extraBytes <= 0) {
    return sof;
  }
  const out = new Uint8Array(sof.length + extraBytes);
  out.set(sof);
  return out;
}
