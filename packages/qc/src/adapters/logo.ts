import { readImageText } from "../image-text.ts";
import { hasBannedBaleOrInstagramUrl, merchantWebsiteHost } from "../links.ts";
import { contrastAgainstBanner, contrastPasses, decodeJpeg, findTaraLogo } from "../logo-match.ts";
import { findOtherLogo } from "../merchant-logo.ts";
import type { VisualCheckResult, VisualQcAdapter, VisualQcInput, VisualVerdict } from "../types.ts";

const UNCERTAIN: VisualCheckResult = {
  taraLogo: "uncertain",
  merchantLogo: "uncertain",
  contrast: "uncertain",
  printedLinks: "uncertain",
  printedMerchantSite: "uncertain",
};

function printedLinkVerdict(input: VisualQcInput, text: string | null): VisualVerdict {
  if (hasBannedBaleOrInstagramUrl(`${input.caption}\n${input.link}`)) {
    return "fail";
  }
  if (text === null) {
    return "uncertain";
  }
  return hasBannedBaleOrInstagramUrl(text) ? "fail" : "pass";
}

function printedSiteVerdict(text: string | null): VisualVerdict {
  if (text === null) {
    return "uncertain";
  }
  const compact = text.replace(/\s+/g, "");
  const printed = merchantWebsiteHost(text) !== null || merchantWebsiteHost(compact) !== null;
  return printed ? "pass" : "fail";
}

export function createLogoAdapter(): VisualQcAdapter {
  return {
    name: "logo",
    async inspect(input: VisualQcInput): Promise<VisualCheckResult> {
      const banner = decodeJpeg(input.bytes);
      if (!banner) {
        return { ...UNCERTAIN };
      }
      const match = findTaraLogo(banner);
      const merchantLogo = findOtherLogo(banner, match) ? "pass" : "fail";
      const text = readImageText(input.bytes);
      const printedLinks = printedLinkVerdict(input, text);
      const printedMerchantSite = printedSiteVerdict(text);
      if (!match) {
        return {
          taraLogo: "fail",
          merchantLogo,
          contrast: "uncertain",
          printedLinks,
          printedMerchantSite,
        };
      }
      const measured = contrastAgainstBanner(banner, match);
      return {
        taraLogo: "pass",
        merchantLogo,
        contrast: contrastPasses(match, measured) ? "pass" : "fail",
        printedLinks,
        printedMerchantSite,
      };
    },
  };
}
