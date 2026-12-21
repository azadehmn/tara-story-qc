export const REASON_CODES = {
  dimensions: "dimensions",
  jpeg: "jpeg",
  fileSize: "file_size",
  taraLogo: "tara_logo",
  merchantLogo: "merchant_logo",
  duration: "duration",
  monthlyCap: "monthly_cap",
  onePhoto: "one_photo",
  partnerLink: "partner_link",
  inPersonCaption: "in_person_caption",
  printedPartnerLink: "printed_partner_link",
  intakeWindow: "intake_window",
  contrast: "contrast",
  baleIgLink: "bale_ig_link",
  uncertain: "uncertain",
} as const;

export type ReasonCode = (typeof REASON_CODES)[keyof typeof REASON_CODES];

export type FindingSeverity = "fail" | "uncertain" | "note";
export type FindingSource = "deterministic" | "visual" | "policy";
export type VisualVerdict = "pass" | "fail" | "uncertain";
export type QcVerdict = "approve" | "reject";

export interface QcFinding {
  code: ReasonCode;
  message: string;
  severity: FindingSeverity;
  source: FindingSource;
}

export interface VisualCheckResult {
  taraLogo: VisualVerdict;
  merchantLogo: VisualVerdict;
  contrast: VisualVerdict;
  printedLinks: VisualVerdict;
  /** pass = a merchant website is printed on the image; fail = no merchant website is printed. */
  printedMerchantSite: VisualVerdict;
}

export interface VisualQcInput {
  bytes: Uint8Array;
  caption: string;
  link: string;
  brand: string;
}

export interface VisualQcAdapter {
  readonly name: string;
  inspect(input: VisualQcInput): Promise<VisualCheckResult>;
}

export interface StoryQcInput {
  bytes: Uint8Array;
  submittedAt: Date;
  caption: string;
  link: string;
  photoCount: number;
  merchantKey: string;
  /** Count of this merchant's stories already archived in the Tehran calendar month, excluding this one. */
  priorStoriesThisMonth: number;
  visual: VisualCheckResult;
}

export interface StoryQcResult {
  verdict: QcVerdict;
  findings: QcFinding[];
  primaryReason: string | null;
  primaryCode: ReasonCode | null;
}
