import { DatabaseSync } from "node:sqlite";
import type { QcFinding, QcVerdict, ReasonCode } from "@story-qc/qc";

export type ReplyStatus = "queued" | "sending" | "sent" | "failed" | "pending";
export type Decision = "approved" | "rejected";
export type TabStatus = "checking" | "ai_approved" | "ai_rejected" | "approved" | "rejected";

export interface StoryRow {
  id: string;
  group_id: string;
  source_message_id: number;
  submitted_at: number;
  day: string;
  month_key: string;
  brand: string;
  title: string;
  caption: string;
  link: string;
  image_name: string;
  photo_count: number;
  merchant_key: string;
  media_group_id: string | null;
  ai_verdict: QcVerdict | null;
  primary_reason: string | null;
  primary_code: string | null;
  operator_note: string;
  operator_decision: Decision | null;
}

export interface ReplyRow {
  id: string;
  story_id: string;
  event_id: string;
  decision: Decision;
  reason: string;
  status: ReplyStatus;
  resend: number;
  created_at: number;
}

export interface FindingRow {
  story_id: string;
  code: string;
  message: string;
  source: string;
  severity: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  source_message_id INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL,
  day TEXT NOT NULL,
  month_key TEXT NOT NULL,
  brand TEXT NOT NULL,
  title TEXT NOT NULL,
  caption TEXT NOT NULL,
  link TEXT NOT NULL,
  image_name TEXT NOT NULL,
  photo_count INTEGER NOT NULL,
  merchant_key TEXT NOT NULL,
  media_group_id TEXT,
  ai_verdict TEXT,
  primary_reason TEXT,
  primary_code TEXT,
  operator_note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS qc_findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id TEXT NOT NULL,
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  source TEXT NOT NULL,
  severity TEXT NOT NULL,
  FOREIGN KEY (story_id) REFERENCES stories(id)
);
CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  resend INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (story_id) REFERENCES stories(id)
);
CREATE INDEX IF NOT EXISTS stories_day ON stories(day);
CREATE INDEX IF NOT EXISTS stories_merchant_month ON stories(merchant_key, month_key);
CREATE INDEX IF NOT EXISTS replies_story ON replies(story_id, created_at);
`;

function rows<T>(value: unknown): T {
  return value as T;
}

export class DeskDb {
  readonly raw: DatabaseSync;

  constructor(file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec("PRAGMA journal_mode = WAL;");
    this.raw.exec("PRAGMA foreign_keys = ON;");
    this.raw.exec(SCHEMA);
    const storyColumns = rows<Array<{ name: string }>>(this.raw.prepare("PRAGMA table_info(stories)").all());
    if (!storyColumns.some((column) => column.name === "operator_decision")) {
      this.raw.exec("ALTER TABLE stories ADD COLUMN operator_decision TEXT");
    }
    this.raw.exec("UPDATE replies SET status = 'pending' WHERE status = 'sending'");
  }

  private immediate<T>(fn: () => T): T {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.raw.exec("COMMIT");
      return result;
    } catch (error) {
      this.raw.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    this.raw.close();
  }

  getMeta(key: string): string | null {
    const row = this.raw.prepare("SELECT value FROM meta WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.raw
      .prepare(
        "INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, value);
  }

  insertStory(row: StoryRow): boolean {
    const result = this.raw
      .prepare(
        `INSERT OR IGNORE INTO stories (
          id, group_id, source_message_id, submitted_at, day, month_key, brand, title,
          caption, link, image_name, photo_count, merchant_key, media_group_id,
          ai_verdict, primary_reason, primary_code, operator_note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.group_id,
        row.source_message_id,
        row.submitted_at,
        row.day,
        row.month_key,
        row.brand,
        row.title,
        row.caption,
        row.link,
        row.image_name,
        row.photo_count,
        row.merchant_key,
        row.media_group_id,
        row.ai_verdict,
        row.primary_reason,
        row.primary_code,
        row.operator_note,
      );
    return result.changes > 0;
  }

  getStory(id: string): StoryRow | undefined {
    return rows<StoryRow | undefined>(this.raw.prepare("SELECT * FROM stories WHERE id = ?").get(id));
  }

  listStories(): StoryRow[] {
    return rows<StoryRow[]>(
      this.raw.prepare("SELECT * FROM stories ORDER BY submitted_at DESC, id DESC").all(),
    );
  }

  countMerchantMonth(merchantKey: string, monthKey: string, excludingId?: string): number {
    if (excludingId) {
      const row = this.raw
        .prepare(
          "SELECT COUNT(*) AS n FROM stories WHERE merchant_key = ? AND month_key = ? AND id != ?",
        )
        .get(merchantKey, monthKey, excludingId) as { n: number };
      return Number(row.n);
    }
    const row = this.raw
      .prepare("SELECT COUNT(*) AS n FROM stories WHERE merchant_key = ? AND month_key = ?")
      .get(merchantKey, monthKey) as { n: number };
    return Number(row.n);
  }

  mediaGroupTaken(groupId: string, mediaGroupId: string, excludingId: string): boolean {
    const row = this.raw
      .prepare(
        "SELECT 1 AS ok FROM stories WHERE group_id = ? AND media_group_id = ? AND id != ? LIMIT 1",
      )
      .get(groupId, mediaGroupId, excludingId) as { ok: number } | undefined;
    return Boolean(row);
  }

  saveQc(storyId: string, verdict: QcVerdict, primaryReason: string | null, primaryCode: ReasonCode | null, findings: QcFinding[]): void {
    this.immediate(() => {
      this.raw.prepare("DELETE FROM qc_findings WHERE story_id = ?").run(storyId);
      const insert = this.raw.prepare(
        "INSERT INTO qc_findings (story_id, code, message, source, severity) VALUES (?, ?, ?, ?, ?)",
      );
      for (const finding of findings) {
        insert.run(storyId, finding.code, finding.message, finding.source, finding.severity);
      }
      this.raw
        .prepare(
          "UPDATE stories SET ai_verdict = ?, primary_reason = ?, primary_code = ? WHERE id = ?",
        )
        .run(verdict, primaryReason, primaryCode, storyId);
    });
  }

  findings(storyId: string): FindingRow[] {
    return rows<FindingRow[]>(
      this.raw
        .prepare("SELECT story_id, code, message, source, severity FROM qc_findings WHERE story_id = ?")
        .all(storyId),
    );
  }

  allFindings(): FindingRow[] {
    return rows<FindingRow[]>(
      this.raw.prepare("SELECT story_id, code, message, source, severity FROM qc_findings").all(),
    );
  }

  repliesFor(storyId: string): ReplyRow[] {
    return rows<ReplyRow[]>(
      this.raw.prepare("SELECT * FROM replies WHERE story_id = ? ORDER BY created_at, id").all(storyId),
    );
  }

  allReplies(): ReplyRow[] {
    return rows<ReplyRow[]>(this.raw.prepare("SELECT * FROM replies ORDER BY created_at, id").all());
  }

  latestActiveReply(storyId: string): ReplyRow | undefined {
    const rows = this.repliesFor(storyId);
    return [...rows].reverse().find((row) =>
      row.status === "queued" ||
      row.status === "sending" ||
      row.status === "sent" ||
      row.status === "pending" ||
      row.status === "failed",
    );
  }

  hasAnyReply(storyId: string): boolean {
    const row = this.raw.prepare("SELECT 1 AS ok FROM replies WHERE story_id = ? LIMIT 1").get(storyId) as
      | { ok: number }
      | undefined;
    return Boolean(row);
  }

  queueAutomatic(storyId: string, decision: Decision, reason: string): boolean {
    if (decision !== "rejected" || this.hasAnyReply(storyId)) {
      return false;
    }
    this.raw
      .prepare(
        `INSERT INTO replies (id, story_id, event_id, decision, reason, status, resend, created_at)
         VALUES (?, ?, 'automatic', ?, ?, 'queued', 0, ?)`,
      )
      .run(`${storyId}:automatic`, storyId, decision, reason, Date.now());
    return true;
  }

  queueOperator(storyId: string, eventId: string, decision: Decision, reason: string, resend: boolean): void {
    this.immediate(() => {
      const story = this.getStory(storyId);
      if (!story) {
        throw new Error("پیام اصلی در آرشیو این گروه پیدا نشد.");
      }
      if (story.operator_decision) {
        throw new Error("این پرونده قبلاً توسط اپراتور تعیین وضعیت شده است.");
      }
      if (!story.ai_verdict) {
        throw new Error("بررسی هوش مصنوعی هنوز تمام نشده است.");
      }
      const delivered = rows<ReplyRow | undefined>(
        this.raw
          .prepare(
            "SELECT * FROM replies WHERE story_id = ? AND status IN ('queued', 'sending', 'sent', 'pending') ORDER BY created_at DESC, id DESC LIMIT 1",
          )
          .get(storyId),
      );
      this.raw.prepare("UPDATE stories SET operator_decision = ? WHERE id = ?").run(decision, storyId);
      const id = `${storyId}:${eventId}`;
      const inserted = this.raw
        .prepare(
          `INSERT OR IGNORE INTO replies (id, story_id, event_id, decision, reason, status, resend, created_at)
           VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
        )
        .run(id, storyId, eventId, decision, reason, delivered || resend ? 1 : 0, Date.now());
      if (!inserted.changes) {
        const previous = rows<{ reason: string; decision: string } | undefined>(
          this.raw.prepare("SELECT reason, decision FROM replies WHERE id = ?").get(id),
        );
        if (previous && (previous.reason !== reason || previous.decision !== decision)) {
          throw new Error("این تصمیم قبلاً با محتوای دیگری ثبت شده است.");
        }
      }
    });
  }

  takeQueuedReply(): ReplyRow | undefined {
    const row = rows<ReplyRow | undefined>(
      this.raw.prepare("SELECT * FROM replies WHERE status = 'queued' ORDER BY created_at, id LIMIT 1").get(),
    );
    if (!row) {
      return undefined;
    }
    this.raw.prepare("UPDATE replies SET status = 'sending' WHERE id = ?").run(row.id);
    return { ...row, status: "sending" };
  }

  setReplyStatus(id: string, status: ReplyStatus): void {
    this.raw.prepare("UPDATE replies SET status = ? WHERE id = ?").run(status, id);
  }

  setOperatorNote(storyId: string, note: string): void {
    this.raw.prepare("UPDATE stories SET operator_note = ? WHERE id = ?").run(note, storyId);
  }
}
