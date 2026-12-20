import { RULE_CATALOG, tehranParts } from "@story-qc/qc";
import type { DeskDb, ReplyRow, StoryRow, TabStatus } from "./db.ts";
import { replyLabel } from "./replies.ts";

export interface PanelStory {
  id: string;
  brand: string;
  title: string;
  link: string;
  day: string;
  submittedAt: number;
  imageUrl: string;
  status: TabStatus;
  qc: Array<{ code: string; message: string; source: string; severity: string }>;
  primaryReason: string | null;
  aiVerdict: string | null;
  operatorNote: string;
  replyStatus: string | null;
  replyLabel: string;
  canOverride: boolean;
  canResend: boolean;
  currentDecision: "approved" | "rejected" | null;
}

function currentDecision(reply: ReplyRow | undefined, story: StoryRow): "approved" | "rejected" | null {
  if (reply) {
    return reply.decision;
  }
  if (story.ai_verdict === "approve") {
    return "approved";
  }
  if (story.ai_verdict === "reject") {
    return "rejected";
  }
  return null;
}

function tabStatus(reply: ReplyRow | undefined, story: StoryRow): TabStatus {
  if (!story.ai_verdict) {
    return "checking";
  }
  const sent = reply && (reply.status === "sent" || reply.status === "pending");
  if (!sent) {
    return "queue";
  }
  return reply!.decision === "approved" ? "approved" : "rejected";
}

export function toPanelStory(db: DeskDb, story: StoryRow): PanelStory {
  const reply = db.latestActiveReply(story.id);
  const decision = currentDecision(reply, story);
  const status = tabStatus(reply, story);
  const canOverride = Boolean(!reply || reply.status === "queued" || reply.status === "failed");
  const canResend = Boolean(
    reply && (reply.status === "sent" || reply.status === "failed" || reply.status === "pending"),
  );
  return {
    id: story.id,
    brand: story.brand,
    title: story.title,
    link: story.link,
    day: story.day,
    submittedAt: story.submitted_at,
    imageUrl: `/archive/${story.image_name}`,
    status: status === "checking" ? "queue" : status,
    qc: db.findings(story.id),
    primaryReason: story.primary_reason,
    aiVerdict: story.ai_verdict,
    operatorNote: story.operator_note,
    replyStatus: reply?.status ?? null,
    replyLabel: replyLabel(reply?.status),
    canOverride,
    canResend,
    currentDecision: decision,
  };
}

export function buildState(db: DeskDb, status: string) {
  const today = tehranParts(new Date()).calendarDate;
  const items = db.listStories().map((story) => toPanelStory(db, story));
  const findings = db.allFindings();
  const reasons = RULE_CATALOG.map((rule) => ({
    ...rule,
    failCount: findings.filter((row) => row.code === rule.code && row.severity !== "note").length,
  }));
  return { status, today, items, reasons };
}
