import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jpegWithSize, tehranParts, type VisualQcAdapter } from "@story-qc/qc";
import type { Config } from "./config.ts";
import type { DeskDb, StoryRow } from "./db.ts";
import { runQc, writePhoto } from "./qc-pipeline.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

function tryRead(file: string): Uint8Array | null {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

function sampleJpeg(kind: "ok" | "small"): Uint8Array {
  const file = kind === "ok" ? "story-ok.jpg" : "story-small.jpg";
  const fromDisk = tryRead(path.join(here, "../fixtures", file));
  if (fromDisk) {
    return fromDisk;
  }
  return kind === "ok" ? jpegWithSize(1080, 1920, 12_000) : jpegWithSize(1000, 1500, 8000);
}

export async function seedDemo(db: DeskDb, config: Config, adapter: VisualQcAdapter): Promise<void> {
  if (db.listStories().length) {
    return;
  }
  const now = tehranParts(new Date());
  const samples: Array<{
    id: string;
    brand: string;
    title: string;
    link: string;
    kind: "ok" | "small";
    caption: string;
  }> = [
    {
      id: "demo-1",
      brand: "shop.example.com",
      title: "نمونه با لینک فروشگاه",
      link: "https://shop.example.com",
      kind: "ok",
      caption: "فروش ویژه https://shop.example.com",
    },
    {
      id: "demo-2",
      brand: "بدون دامنه",
      title: "برای پوشاک به‌مدت ۴۸ ساعت استوری شود",
      link: "",
      kind: "small",
      caption: "برای پوشاک به‌مدت ۴۸ ساعت استوری شود",
    },
    {
      id: "demo-3",
      brand: "instagram.com",
      title: "کپشن با لینک اینستاگرام",
      link: "https://instagram.com/demo",
      kind: "ok",
      caption: "صفحه ما https://instagram.com/demo",
    },
  ];

  for (const sample of samples) {
    const bytes = sampleJpeg(sample.kind);
    const imageName = `${sample.id}.jpeg`;
    writePhoto(config, imageName, bytes);
    const story: StoryRow = {
      id: sample.id,
      group_id: "demo",
      source_message_id: Number(sample.id.slice(-1)),
      submitted_at: Math.floor(Date.now() / 1000) - 60,
      day: now.calendarDate,
      month_key: now.monthKey,
      brand: sample.brand,
      title: sample.title,
      caption: sample.caption,
      link: sample.link,
      image_name: imageName,
      photo_count: 1,
      merchant_key: sample.brand,
      media_group_id: null,
      ai_verdict: null,
      primary_reason: null,
      primary_code: null,
      operator_note: "",
      operator_decision: null,
    };
    if (db.insertStory(story)) {
      await runQc(db, adapter, story, bytes);
    }
  }
}
