import { writeFileSync } from "node:fs";
import path from "node:path";
import {
  createStubAdapter,
  evaluateStory,
  replyText,
  type QcVerdict,
  type VisualQcAdapter,
} from "@story-qc/qc";
import type { Config } from "./config.ts";
import type { DeskDb, StoryRow } from "./db.ts";

export function createVisualAdapter(config: Config): VisualQcAdapter {
  if (config.visualAdapter !== "stub") {
    throw new Error(
      `Unknown VISUAL_QC_ADAPTER=${config.visualAdapter}. Supported: stub. Set VISUAL_QC_ADAPTER=stub (default) to run without a visual model.`,
    );
  }
  return createStubAdapter(config.stubMode);
}

export async function runQc(
  db: DeskDb,
  adapter: VisualQcAdapter,
  story: StoryRow,
  bytes: Uint8Array,
): Promise<QcVerdict> {
  const monthCount = db.countMerchantMonth(story.merchant_key, story.month_key, story.id);
  const photoCount =
    story.media_group_id && db.mediaGroupTaken(story.group_id, story.media_group_id, story.id)
      ? 2
      : story.photo_count;
  const visual = await adapter.inspect({
    bytes,
    caption: story.caption,
    link: story.link,
    brand: story.brand,
  });
  const result = evaluateStory({
    bytes,
    submittedAt: new Date(story.submitted_at * 1000),
    caption: story.caption,
    link: story.link,
    photoCount,
    merchantKey: story.merchant_key,
    priorStoriesThisMonth: monthCount,
    visual,
  });
  db.saveQc(story.id, result.verdict, result.primaryReason, result.primaryCode, result.findings);
  const decision = result.verdict === "approve" ? "approved" : "rejected";
  const reason = result.verdict === "approve" ? "" : (result.primaryReason ?? "").slice(0, 500);
  db.queueAutomatic(story.id, decision, reason);
  return result.verdict;
}

export function photoPath(config: Config, imageName: string): string {
  return path.join(config.photosDir, imageName);
}

export function writePhoto(config: Config, imageName: string, bytes: Uint8Array): void {
  writeFileSync(photoPath(config, imageName), bytes);
}

export { replyText };
