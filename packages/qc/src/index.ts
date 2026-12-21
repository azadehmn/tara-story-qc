export { createLogoAdapter } from "./adapters/logo.ts";
export { createStubAdapter, parseStubMode, type StubMode } from "./adapters/stub.ts";
export { runDeterministic } from "./deterministic.ts";
export { evaluateStory } from "./engine.ts";
export { inspectImage, MAX_FILE_BYTES, REQUIRED_HEIGHT, REQUIRED_WIDTH } from "./image-meta.ts";
export { jpegWithSize } from "./jpeg-bytes.ts";
export {
  brandFromLink,
  extractHosts,
  hasBannedBaleOrInstagramUrl,
  hasInPersonMarker,
  hasUsablePartnerLink,
  isOnlinePartner,
  looksLikeOnlinePartner,
  merchantWebsiteHost,
} from "./links.ts";
export { catalogByCode, MESSAGES, RULE_CATALOG } from "./reasons.ts";
export { APPROVE_REPLY, rejectReply, replyText } from "./reply-text.ts";
export { ALL_PASS_VISUAL, runVisual } from "./visual.ts";
export { inIntakeWindow, tehranParts } from "./window.ts";
export {
  REASON_CODES,
  type QcFinding,
  type QcVerdict,
  type ReasonCode,
  type StoryQcInput,
  type StoryQcResult,
  type VisualCheckResult,
  type VisualQcAdapter,
  type VisualQcInput,
  type VisualVerdict,
} from "./types.ts";
