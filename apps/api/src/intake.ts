import {
  brandFromLink,
  tehranParts,
} from "@story-qc/qc";
import type { VisualQcAdapter } from "@story-qc/qc";
import {
  BaleClient,
  BaleError,
  bestPhotoId,
  collectLinks,
  extensionFor,
  normalizeTitle,
  type BaleMessage,
  type BaleUpdate,
} from "./bale.ts";
import type { Config } from "./config.ts";
import type { DeskDb, StoryRow } from "./db.ts";
import { runQc, writePhoto } from "./qc-pipeline.ts";

export interface IntakeState {
  status: string;
}

function captionOf(message: BaleMessage): string {
  return (message.caption ?? "").trim();
}

function linkOf(message: BaleMessage, caption: string): string {
  const urls = collectLinks(message, caption);
  if (urls[0]) {
    return urls[0];
  }
  const match = caption.match(/(?<![@\w.-])(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?:\/[^\s]*)?/);
  return match ? `https://${match[0]}` : "";
}

export async function processUpdates(
  db: DeskDb,
  config: Config,
  client: BaleClient,
  adapter: VisualQcAdapter,
  updates: BaleUpdate[],
  state: IntakeState,
): Promise<number> {
  if (!updates.length) {
    return 0;
  }
  const title = normalizeTitle(config.groupTitle);
  const groups = new Map<string, Map<number, BaleMessage>>();
  for (const update of updates) {
    const message = update.message ?? update.edited_message;
    if (!message?.chat) {
      continue;
    }
    const chat = message.chat;
    if (chat.type !== "group" && chat.type !== "supergroup") {
      continue;
    }
    if (normalizeTitle(chat.title ?? "") !== title) {
      continue;
    }
    if (!bestPhotoId(message)) {
      continue;
    }
    const chatId = String(chat.id);
    if (!groups.has(chatId)) {
      groups.set(chatId, new Map());
    }
    groups.get(chatId)!.set(message.message_id, message);
  }

  let locked = db.getMeta("group_id");
  if (groups.size && !locked) {
    if (groups.size > 1) {
      throw new BaleError("چند گروه هم‌نام پیدا شد. دریافت متوقف شد.");
    }
    locked = [...groups.keys()][0]!;
    db.setMeta("group_id", locked);
  }
  if (!locked) {
    return updates.length;
  }

  const messages = groups.get(locked) ?? new Map();
  let saved = 0;
  let failed = 0;
  for (const [mid, message] of [...messages.entries()].sort((a, b) => a[0] - b[0])) {
    const id = `bale-${locked}-${mid}`;
    if (db.getStory(id)) {
      continue;
    }
    const photo = bestPhotoId(message);
    if (!photo) {
      continue;
    }
    try {
      const bytes = await client.download(photo.fileId);
      const ext = extensionFor(bytes);
      const imageName = `${id}.${ext}`;
      writePhoto(config, imageName, bytes);
      const caption = captionOf(message);
      const link = linkOf(message, caption);
      const submitted = new Date(message.date * 1000);
      const parts = tehranParts(submitted);
      const brand = brandFromLink(link);
      const story: StoryRow = {
        id,
        group_id: locked,
        source_message_id: mid,
        submitted_at: message.date,
        day: parts.calendarDate,
        month_key: parts.monthKey,
        brand,
        title: caption || "بدون کپشن",
        caption,
        link,
        image_name: imageName,
        photo_count: photo.count,
        merchant_key: brand,
        media_group_id: message.media_group_id ?? null,
        ai_verdict: null,
        primary_reason: null,
        primary_code: null,
        operator_note: "",
        operator_decision: null,
      };
      if (db.insertStory(story)) {
        await runQc(db, adapter, story, bytes);
        saved += 1;
      }
    } catch {
      failed += 1;
    }
    state.status = `دریافت از بله · ${saved} عکس جدید ذخیره شد · ${failed} خطا`;
  }
  if (failed) {
    throw new BaleError("Incomplete batch");
  }
  const nextOffset = Math.max(...updates.map((u) => u.update_id)) + 1;
  db.setMeta("bale_offset", String(nextOffset));
  return updates.length;
}

export async function intakeLoop(
  db: DeskDb,
  config: Config,
  client: BaleClient,
  adapter: VisualQcAdapter,
  state: IntakeState,
  signal: AbortSignal,
): Promise<void> {
  try {
    const me = (await client.call("getMe")) as { username?: string };
    const username = (me.username ?? "").toLowerCase().replace(/^@/, "");
    if (config.baleUsername && username !== config.baleUsername) {
      state.status = "توکن متعلق به بازوی استوری تارا نیست.";
      return;
    }
    const webhook = (await client.call("getWebhookInfo")) as { url?: string };
    if (webhook.url) {
      state.status = "وب‌هوک بازو فعال است. امکان دریافت مستقیم وجود ندارد.";
      return;
    }
  } catch {
    state.status = "بررسی اتصال بله ناموفق بود. توکن و شبکه را بررسی کنید.";
    return;
  }

  while (!signal.aborted) {
    try {
      const offset = Number(db.getMeta("bale_offset") ?? "0");
      const batch = ((await client.call("getUpdates", {
        offset,
        limit: 100,
        timeout: 25,
      })) ?? []) as BaleUpdate[];
      const received = await processUpdates(db, config, client, adapter, batch, state);
      if (!state.status.startsWith("دریافت از بله")) {
        state.status = "آرشیو روزانهٔ گروه تست استوری · شنبه تا چهارشنبه ۹ تا ۱۳ به وقت تهران";
      }
      if (received < 100) {
        await sleep(2_000, signal);
      }
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      state.status =
        (state.status.startsWith("دریافت از بله") ? state.status.split(" · تلاش دوباره")[0] : "خطا در دریافت عکس") +
        " · تلاش دوباره تا ۱۵ ثانیهٔ دیگر";
      if (!(error instanceof BaleError)) {
        state.status = "خطا در دریافت یا ذخیرهٔ عکس. اتصال و پوشه را بررسی کنید.";
      }
      await sleep(15_000, signal);
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
