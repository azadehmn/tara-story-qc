import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseStubMode, type StubMode } from "@story-qc/qc";

export interface Config {
  baleToken: string | null;
  baleUsername: string;
  baleOrigin: string;
  groupTitle: string;
  dataDir: string;
  photosDir: string;
  dbPath: string;
  host: string;
  port: number;
  visualAdapter: string;
  stubMode: StubMode;
  demo: boolean;
  webRoot: string;
}

function truthy(value: string | undefined): boolean {
  return value === "1" || value === "true" || value === "yes";
}

function loadDotEnv(file: string): void {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

export function loadConfig(cwd = process.cwd()): Config {
  loadDotEnv(path.resolve(cwd, ".env"));
  loadDotEnv(path.resolve(cwd, "../../.env"));

  const dataDir = path.resolve(cwd, process.env["DATA_DIR"] ?? "./archive");
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const photosDir = path.join(dataDir, "photos");
  mkdirSync(photosDir, { recursive: true, mode: 0o700 });

  const token = process.env["BALE_BOT_TOKEN"]?.trim() || null;
  if (token && !/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error("Invalid Bale bot token format");
  }

  const webRoot = path.resolve(cwd, process.env["WEB_ROOT"] ?? "../web/dist");

  return {
    baleToken: token,
    baleUsername: (process.env["BALE_BOT_USERNAME"] ?? "tarastoryqcbot").toLowerCase().replace(/^@/, ""),
    baleOrigin: process.env["BALE_API_ORIGIN"] ?? "https://tapi.bale.ai",
    groupTitle: process.env["BALE_GROUP_TITLE"] ?? "تست استوری",
    dataDir,
    photosDir,
    dbPath: path.join(dataDir, "desk.sqlite3"),
    host: process.env["HOST"] ?? "0.0.0.0",
    port: Number(process.env["PORT"] ?? 8765),
    visualAdapter: process.env["VISUAL_QC_ADAPTER"] ?? "logo",
    stubMode: parseStubMode(process.env["VISUAL_QC_STUB_MODE"]),
    demo: truthy(process.env["DEMO"]) || !token,
    webRoot,
  };
}
