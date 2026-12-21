import { hasBannedBaleOrInstagramUrl, isOnlinePartner } from "../links.ts";
import type { VisualCheckResult, VisualQcAdapter, VisualQcInput, VisualVerdict } from "../types.ts";

export type StubMode = "fail_closed" | "pass";

function closed(verdictWhenKnownFail: boolean): VisualVerdict {
  if (verdictWhenKnownFail) {
    return "fail";
  }
  return "uncertain";
}

/**
 * Default visual adapter. No model weights.
 * fail_closed: uncertain on logos/contrast/print unless a banned URL is already in the caption.
 * pass: visual rules pass so operators can exercise approve without a model.
 */
export function createStubAdapter(mode: StubMode = "fail_closed"): VisualQcAdapter {
  return {
    name: "stub",
    async inspect(input: VisualQcInput): Promise<VisualCheckResult> {
      if (mode === "pass") {
        return {
          taraLogo: "pass",
          merchantLogo: "pass",
          contrast: "pass",
          printedLinks: hasBannedBaleOrInstagramUrl(`${input.caption}\n${input.link}`)
            ? "fail"
            : "pass",
          printedMerchantSite: isOnlinePartner(input.caption, input.link) ? "pass" : "fail",
        };
      }
      const banned = hasBannedBaleOrInstagramUrl(`${input.caption}\n${input.link}`);
      return {
        taraLogo: closed(false),
        merchantLogo: closed(false),
        contrast: closed(false),
        printedLinks: closed(banned),
        printedMerchantSite: "uncertain",
      };
    },
  };
}

export function parseStubMode(value: string | undefined): StubMode {
  return value === "pass" ? "pass" : "fail_closed";
}
