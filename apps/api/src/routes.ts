import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { DeskDb } from "./db.ts";
import { buildState } from "./panel-state.ts";
import { replyLabel } from "./replies.ts";

const EVENT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

interface ReplyBody {
  id?: string;
  decision?: string;
  note?: string;
  event?: string;
  resend?: boolean;
}

export function registerRoutes(
  app: FastifyInstance,
  db: DeskDb,
  config: Config,
  statusOf: () => string,
): void {
  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/state", async () => buildState(db, statusOf()));

  app.get("/api/reasons", async () => buildState(db, statusOf()).reasons);

  app.get("/api/reply-status", async () => {
    const map: Record<string, string> = {};
    for (const row of db.allReplies()) {
      map[row.id] = replyLabel(row.status);
    }
    return map;
  });

  app.post("/api/reply", async (request, reply) => {
    const body = request.body as ReplyBody | ReplyBody[];
    const entries = Array.isArray(body) ? body : [body];
    if (!entries.length || entries.length > 100) {
      return reply.code(400).send({ error: "فهرست تصمیم‌ها نامعتبر است." });
    }
    try {
      for (const entry of entries) {
        applyDecision(db, entry, false);
      }
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "invalid" });
    }
    return reply.code(202).send({ status: replyLabel("queued") });
  });

  app.post("/api/reply/resend", async (request, reply) => {
    const body = request.body as ReplyBody;
    try {
      applyDecision(db, { ...body, resend: true }, true);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "invalid" });
    }
    return reply.code(202).send({ status: replyLabel("queued") });
  });

  app.get("/archive/:name", async (request, reply) => {
    const name = (request.params as { name: string }).name;
    if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
      return reply.code(400).send();
    }
    const file = path.join(config.photosDir, name);
    if (!existsSync(file)) {
      return reply.code(404).send();
    }
    const buf = await readFile(file);
    const ext = path.extname(name).slice(1);
    const mime =
      ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
    return reply.type(mime).send(buf);
  });
}

function applyDecision(db: DeskDb, entry: ReplyBody, resend: boolean): void {
  const id = entry.id;
  const decision = entry.decision;
  const event = entry.event ?? randomUUID();
  const note = typeof entry.note === "string" ? entry.note : "";
  if (!id || !db.getStory(id)) {
    throw new Error("پیام اصلی در آرشیو این گروه پیدا نشد.");
  }
  if (!EVENT_ID.test(event)) {
    throw new Error("شناسهٔ تصمیم نامعتبر است.");
  }
  if (decision !== "approved" && decision !== "rejected") {
    throw new Error("تصمیم نامعتبر است.");
  }
  if (decision === "approved" && note !== "") {
    throw new Error("تأیید نباید دلیل رد داشته باشد.");
  }
  if (decision === "rejected" && (note.trim().length < 1 || note.trim().length > 500)) {
    throw new Error("دلیل رد نامعتبر است.");
  }
  db.setOperatorNote(id, note.trim());
  db.queueOperator(id, event, decision, note.trim(), resend || Boolean(entry.resend));
}
