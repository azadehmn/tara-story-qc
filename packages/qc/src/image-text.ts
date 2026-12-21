import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, "../ocr/recognize.swift");
const binary = path.resolve(here, "../ocr/recognize");

let prepared: boolean | null = null;

function ensureBinary(): boolean {
  if (prepared !== null) {
    return prepared;
  }
  try {
    const sourceStat = statSync(source);
    const binaryReady = existsSync(binary) && statSync(binary).mtimeMs >= sourceStat.mtimeMs;
    if (!binaryReady) {
      const compiled = spawnSync("swiftc", ["-O", source, "-o", binary], {
        encoding: "utf8",
        timeout: 120_000,
      });
      if (compiled.status !== 0) {
        prepared = false;
        return prepared;
      }
    }
    prepared = existsSync(binary);
    return prepared;
  } catch {
    prepared = false;
    return prepared;
  }
}

/** Reads Latin text from a story image. Returns null when OCR is unavailable. */
export function readImageText(bytes: Uint8Array): string | null {
  if (!ensureBinary()) {
    return null;
  }
  const dir = mkdtempSync(path.join(tmpdir(), "story-ocr-"));
  const file = path.join(dir, "story.jpg");
  try {
    writeFileSync(file, bytes);
    const result = spawnSync(binary, [file], {
      encoding: "utf8",
      timeout: 20_000,
      maxBuffer: 2_000_000,
    });
    if (result.status !== 0) {
      return null;
    }
    return result.stdout;
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
