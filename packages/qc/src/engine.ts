import { runDeterministic } from "./deterministic.ts";
import { MESSAGES } from "./reasons.ts";
import { REASON_CODES, type QcFinding, type StoryQcInput, type StoryQcResult } from "./types.ts";
import { runVisual } from "./visual.ts";

const DURATION_NOTE: QcFinding = {
  code: REASON_CODES.duration,
  message: MESSAGES.duration,
  severity: "note",
  source: "policy",
};

function isBlocking(finding: QcFinding): boolean {
  return finding.severity === "fail" || finding.severity === "uncertain";
}

export function evaluateStory(input: StoryQcInput): StoryQcResult {
  const findings = [
    ...runDeterministic(input),
    ...runVisual(input.visual, { caption: input.caption, link: input.link }),
    DURATION_NOTE,
  ];
  const blocking = findings.filter(isBlocking);
  if (blocking.length === 0) {
    return { verdict: "approve", findings, primaryReason: null, primaryCode: null };
  }
  const primary = blocking[0]!;
  return {
    verdict: "reject",
    findings,
    primaryReason: primary.message,
    primaryCode: primary.code,
  };
}
