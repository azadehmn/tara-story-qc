import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { createLogoAdapter } from "../src/adapters/logo.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const logoDir = path.resolve(here, "../assets/tara-logos");
const renderSource = path.join(here, "render-text.swift");
const renderBinary = path.join(tmpdir(), "story-qc-render-text");

function jpegWithText(text: string): Uint8Array {
  const compiled = spawnSync("swiftc", ["-O", renderSource, "-o", renderBinary], { encoding: "utf8" });
  assert.equal(compiled.status, 0, compiled.stderr);
  const dir = mkdtempSync(path.join(tmpdir(), "story-link-"));
  const file = path.join(dir, "story.jpg");
  try {
    const rendered = spawnSync(renderBinary, [text, file], { encoding: "utf8" });
    assert.equal(rendered.status, 0, rendered.stderr);
    return new Uint8Array(readFileSync(file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function canvas(width: number, height: number, rgb: [number, number, number]): { width: number; height: number; data: Buffer } {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function paste(dst: { width: number; height: number; data: Buffer }, logoName: string, x: number, y: number, size: number): void {
  const logo = PNG.sync.read(readFileSync(path.join(logoDir, logoName)));
  const height = Math.round((size * logo.height) / logo.width);
  for (let ty = 0; ty < height; ty += 1) {
    for (let tx = 0; tx < size; tx += 1) {
      const sx = Math.min(logo.width - 1, Math.floor((tx * logo.width) / size));
      const sy = Math.min(logo.height - 1, Math.floor((ty * logo.height) / height));
      const si = (sy * logo.width + sx) * 4;
      const alpha = (logo.data[si + 3] ?? 0) / 255;
      if (alpha < 0.2) {
        continue;
      }
      const dx = x + tx;
      const dy = y + ty;
      if (dx < 0 || dy < 0 || dx >= dst.width || dy >= dst.height) {
        continue;
      }
      const di = (dy * dst.width + dx) * 4;
      dst.data[di] = Math.round((logo.data[si] ?? 0) * alpha + (dst.data[di] ?? 0) * (1 - alpha));
      dst.data[di + 1] = Math.round((logo.data[si + 1] ?? 0) * alpha + (dst.data[di + 1] ?? 0) * (1 - alpha));
      dst.data[di + 2] = Math.round((logo.data[si + 2] ?? 0) * alpha + (dst.data[di + 2] ?? 0) * (1 - alpha));
    }
  }
}

function jpegOf(image: { width: number; height: number; data: Buffer }): Uint8Array {
  return new Uint8Array(jpeg.encode(image, 90).data);
}

describe("official Tara logo and banner contrast", () => {
  it("accepts a light official logo on a dark banner", async () => {
    const image = canvas(360, 640, [18, 18, 22]);
    paste(image, "fa one color.png", 210, 40, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "pass");
  });

  it("rejects a light official logo on a light banner", async () => {
    const image = canvas(360, 640, [245, 245, 245]);
    paste(image, "fa one color.png", 210, 40, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "fail");
  });

  it("accepts a dark official logo on a light area of an otherwise dark banner", async () => {
    const image = canvas(360, 640, [28, 22, 40]);
    for (let y = 0; y < 180; y += 1) {
      for (let x = 0; x < image.width; x += 1) {
        const i = (y * image.width + x) * 4;
        image.data[i] = 250;
        image.data[i + 1] = 250;
        image.data[i + 2] = 250;
      }
    }
    paste(image, "fa.png", 210, 36, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "pass");
  });

  it("rejects a dark official logo that blends into a dark banner", async () => {
    const image = canvas(360, 640, [36, 24, 58]);
    paste(image, "fa.png", 210, 40, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "fail");
  });

  it("does not treat a white button corner as the official Tara logo", async () => {
    const image = canvas(360, 640, [36, 28, 52]);
    for (let y = 520; y < 590; y += 1) {
      for (let x = 40; x < 320; x += 1) {
        const i = (y * image.width + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
      }
    }
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "fail");
  });

  it("accepts a dark official logo on a light banner", async () => {
    const image = canvas(360, 640, [245, 245, 245]);
    paste(image, "fa.png", 210, 40, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "pass");
  });

  it("accepts a badge logo on a light banner", async () => {
    const image = canvas(360, 640, [236, 226, 206]);
    paste(image, "T4.png", 210, 40, 110);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.contrast, "pass");
  });

  it("fails when no official Tara logo is present", async () => {
    const image = canvas(360, 640, [30, 30, 30]);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "fail");
    assert.equal(visual.merchantLogo, "fail");
  });

  it("treats a second mark beside the Tara logo as the merchant logo", async () => {
    const image = canvas(360, 640, [28, 22, 36]);
    paste(image, "T4.png", 220, 36, 100);
    for (let y = 500; y < 580; y += 1) {
      for (let x = 40; x < 120; x += 1) {
        const dx = x - 80;
        const dy = y - 540;
        const i = (y * image.width + x) * 4;
        if (dx * dx + dy * dy < 32 * 32) {
          image.data[i] = 240;
          image.data[i + 1] = 240;
          image.data[i + 2] = 245;
        }
        if (dx * dx + dy * dy < 18 * 18) {
          image.data[i] = 90;
          image.data[i + 1] = 40;
          image.data[i + 2] = 180;
        }
      }
    }
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.merchantLogo, "pass");
  });

  it("fails the merchant logo check when the image only has the Tara logo", async () => {
    const image = canvas(360, 640, [28, 22, 36]);
    paste(image, "T4.png", 220, 36, 100);
    const visual = await createLogoAdapter().inspect({
      bytes: jpegOf(image),
      caption: "حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.taraLogo, "pass");
    assert.equal(visual.merchantLogo, "fail");
    assert.equal(visual.printedLinks, "pass");
  });

  it("passes when the image has no Bale or Instagram link", async () => {
    const visual = await createLogoAdapter().inspect({
      bytes: jpegWithText("siavisioncctv.com"),
      caption: "فروش https://siavisioncctv.com",
      link: "https://siavisioncctv.com",
      brand: "siavisioncctv.com",
    });
    assert.equal(visual.printedLinks, "pass");
  });

  it("accepts an in-person image that does not print a website", async () => {
    const visual = await createLogoAdapter().inspect({
      bytes: jpegWithText("Food Hunter"),
      caption: "رستوران فود هانتر حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.printedMerchantSite, "fail");
  });

  it("rejects an in-person image that prints a website", async () => {
    const visual = await createLogoAdapter().inspect({
      bytes: jpegWithText("foodhunter.ir"),
      caption: "رستوران فود هانتر حضوری",
      link: "",
      brand: "حضوری",
    });
    assert.equal(visual.printedMerchantSite, "pass");
  });

  it("fails when the image prints an Instagram link", async () => {
    const visual = await createLogoAdapter().inspect({
      bytes: jpegWithText("instagram.com/siavision"),
      caption: "فروش https://siavisioncctv.com",
      link: "https://siavisioncctv.com",
      brand: "siavisioncctv.com",
    });
    assert.equal(visual.printedLinks, "fail");
  });
});
