import { inspectImage, MAX_FILE_BYTES, REQUIRED_HEIGHT, REQUIRED_WIDTH } from "./image-meta.ts";
import {
  hasBannedBaleOrInstagramUrl,
  hasInPersonMarker,
  hasUsablePartnerLink,
  isOnlinePartner,
  looksLikeOnlinePartner,
} from "./links.ts";
import { dimensionsMessage, MESSAGES } from "./reasons.ts";
import { REASON_CODES, type QcFinding, type StoryQcInput } from "./types.ts";
import { inIntakeWindow } from "./window.ts";

const MONTHLY_CAP = 10;

function fail(code: QcFinding["code"], message: string): QcFinding {
  return { code, message, severity: "fail", source: "deterministic" };
}

export function runDeterministic(input: StoryQcInput): QcFinding[] {
  const findings: QcFinding[] = [];
  const combinedText = `${input.caption}\n${input.link}`;

  if (!inIntakeWindow(input.submittedAt)) {
    findings.push(fail(REASON_CODES.intakeWindow, MESSAGES.intake_window));
  }

  if (input.photoCount !== 1) {
    findings.push(fail(REASON_CODES.onePhoto, MESSAGES.one_photo));
  }

  if (input.bytes.byteLength >= MAX_FILE_BYTES) {
    findings.push(fail(REASON_CODES.fileSize, MESSAGES.file_size));
  }

  const meta = inspectImage(input.bytes);
  if (meta.format !== "jpeg") {
    findings.push(fail(REASON_CODES.jpeg, MESSAGES.jpeg));
  }

  if (meta.format === "jpeg") {
    if (meta.width === null || meta.height === null) {
      findings.push(
        fail(REASON_CODES.dimensions, "ابعاد JPEG خوانا نیست. سایز عکس باید ۱۰۸۰×۱۹۲۰ و عمودی باشد."),
      );
    } else if (meta.width !== REQUIRED_WIDTH || meta.height !== REQUIRED_HEIGHT) {
      findings.push(fail(REASON_CODES.dimensions, dimensionsMessage(meta.width, meta.height)));
    }
  }

  if (input.priorStoriesThisMonth >= MONTHLY_CAP) {
    findings.push(fail(REASON_CODES.monthlyCap, MESSAGES.monthly_cap));
  }

  if (hasBannedBaleOrInstagramUrl(combinedText)) {
    findings.push(fail(REASON_CODES.baleIgLink, MESSAGES.bale_ig_link));
  }

  if (looksLikeOnlinePartner(input.caption, input.link) && !hasUsablePartnerLink(input.link, input.caption)) {
    findings.push(fail(REASON_CODES.partnerLink, MESSAGES.partner_link));
  }

  if (!isOnlinePartner(input.caption, input.link) && !hasInPersonMarker(input.caption)) {
    findings.push(fail(REASON_CODES.inPersonCaption, MESSAGES.in_person_caption));
  }

  return findings;
}
