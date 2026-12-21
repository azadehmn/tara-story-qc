import { RULE_CATALOG, tehranParts } from "@story-qc/qc";
import type { DeskDb, Decision, ReplyRow, StoryRow, TabStatus } from "./db.ts";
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
  operatorDecision: Decision | null;
  replyStatus: string | null;
  replyLabel: string;
  canOverride: boolean;
  canResend: boolean;
  currentDecision: "approved" | "rejected" | null;
}

function currentDecision(story: StoryRow): "approved" | "rejected" | null {
  if (story.operator_decision === "approved" || story.operator_decision === "rejected") {
    return story.operator_decision;
  }
  if (story.ai_verdict === "approve") {
    return "approved";
  }
  if (story.ai_verdict === "reject") {
    return "rejected";
  }
  return null;
}

function tabStatus(story: StoryRow): TabStatus {
  if (!story.ai_verdict) {
    return "checking";
  }
  if (story.operator_decision === "approved") {
    return "approved";
  }
  if (story.operator_decision === "rejected") {
    return "rejected";
  }
  return story.ai_verdict === "approve" ? "ai_approved" : "ai_rejected";
}

export function toPanelStory(db: DeskDb, story: StoryRow): PanelStory {
  const reply: ReplyRow | undefined = db.latestActiveReply(story.id);
  const status = tabStatus(story);
  return {
    id: story.id,
    brand: story.brand,
    title: story.title,
    link: story.link,
    day: story.day,
    submittedAt: story.submitted_at,
    imageUrl: `/archive/${story.image_name}`,
    status,
    qc: db.findings(story.id),
    primaryReason: story.primary_reason,
    aiVerdict: story.ai_verdict,
    operatorNote: story.operator_note,
    operatorDecision: story.operator_decision === "approved" || story.operator_decision === "rejected"
      ? story.operator_decision
      : null,
    replyStatus: reply?.status ?? null,
    replyLabel: replyLabel(reply?.status),
    canOverride: Boolean(story.ai_verdict) && !story.operator_decision,
    canResend: false,
    currentDecision: currentDecision(story),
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
