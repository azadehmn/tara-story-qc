import { MESSAGES } from "./reasons.ts";
import {
  REASON_CODES,
  type QcFinding,
  type ReasonCode,
  type VisualCheckResult,
  type VisualVerdict,
} from "./types.ts";

const VISUAL_RULES: Array<{
  key: keyof VisualCheckResult;
  code: ReasonCode;
  label: string;
}> = [
  { key: "taraLogo", code: REASON_CODES.taraLogo, label: "وجود لوگوی تارا" },
  { key: "merchantLogo", code: REASON_CODES.merchantLogo, label: "وجود لوگوی پذیرنده" },
  { key: "contrast", code: REASON_CODES.contrast, label: MESSAGES.contrast },
  { key: "printedLinks", code: REASON_CODES.baleIgLink, label: "نبود لینک بله و اینستاگرام در تصویر" },
];

function visualFinding(code: ReasonCode, verdict: VisualVerdict, label: string): QcFinding | null {
  if (verdict === "pass") {
    return null;
  }
  if (verdict === "uncertain") {
    return {
      code,
      message: `نامطمئن · بررسی دستی لازم است · ${label}`,
      severity: "uncertain",
      source: "visual",
    };
  }
  return {
    code,
    message: `رعایت نشده · ${label}`,
    severity: "fail",
    source: "visual",
  };
}

export function runVisual(result: VisualCheckResult): QcFinding[] {
  const findings: QcFinding[] = [];
  for (const rule of VISUAL_RULES) {
    const finding = visualFinding(rule.code, result[rule.key], rule.label);
    if (finding) {
      findings.push(finding);
    }
  }
  return findings;
}

export const ALL_PASS_VISUAL: VisualCheckResult = {
  taraLogo: "pass",
  merchantLogo: "pass",
  contrast: "pass",
  printedLinks: "pass",
};
