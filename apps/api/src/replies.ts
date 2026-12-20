import { replyText } from "@story-qc/qc";
import { BaleClient, BaleError } from "./bale.ts";
import type { DeskDb } from "./db.ts";

const LABELS: Record<string, string> = {
  queued: "در صف ارسال…",
  sending: "در حال ارسال به بله…",
  sent: "ارسال شد",
  failed: "بله ارسال را رد کرد. مجوز ارسال و پیام اصلی را بررسی کنید.",
  pending: "نتیجه ارسال نامشخص است. گروه را بررسی کنید.",
};

export function replyLabel(status: string | null | undefined): string {
  if (!status) {
    return "";
  }
  return LABELS[status] ?? status;
}

export async function deliverLoop(
  db: DeskDb,
  client: BaleClient,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    const job = db.takeQueuedReply();
    if (!job) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve(undefined);
          },
          { once: true },
        );
      });
      continue;
    }
    const story = db.getStory(job.story_id);
    if (!story) {
      db.setReplyStatus(job.id, "failed");
      continue;
    }
    const text = replyText(job.decision, job.reason);
    try {
      const result = await client.sendMessage(story.group_id, text, story.source_message_id);
      db.setReplyStatus(job.id, result.message_id ? "sent" : "pending");
    } catch (error) {
      db.setReplyStatus(
        job.id,
        error instanceof BaleError && error.message.includes("was rejected") ? "failed" : "pending",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

export { LABELS as REPLY_STATUS };
