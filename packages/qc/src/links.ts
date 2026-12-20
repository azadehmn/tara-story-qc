const BANNED_HOST = /(?:^|\.)((?:instagram\.com|instagr\.am|bale\.ai|bale\.ir|ble\.ir))$/i;

const URL_RE =
  /(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#][^\s]*)?/gi;

function hostnameOf(matchHost: string): string {
  return matchHost.replace(/^www\./i, "").toLowerCase();
}

export function extractHosts(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.matchAll(URL_RE)) {
    const host = match[1];
    if (host) {
      hosts.push(hostnameOf(host));
    }
  }
  return hosts;
}

export function hasBannedBaleOrInstagramUrl(text: string): boolean {
  return extractHosts(text).some((host) => BANNED_HOST.test(host));
}

export function merchantWebsiteHost(text: string): string | null {
  for (const host of extractHosts(text)) {
    if (!BANNED_HOST.test(host)) {
      return host;
    }
  }
  return null;
}

export function looksLikeOnlinePartner(caption: string, link: string): boolean {
  return merchantWebsiteHost(`${caption} ${link}`) !== null || extractHosts(`${caption} ${link}`).length > 0;
}

export function hasUsablePartnerLink(link: string, caption: string): boolean {
  const combined = `${link} ${caption}`;
  if (!merchantWebsiteHost(combined)) {
    return false;
  }
  try {
    if (link) {
      const url = new URL(link);
      if (["http:", "https:"].includes(url.protocol) && merchantWebsiteHost(url.hostname)) {
        return true;
      }
    }
  } catch {
    // caption-only domain below
  }
  return merchantWebsiteHost(caption) !== null;
}

export function brandFromLink(link: string, fallback = "بدون دامنه"): string {
  try {
    if (!link) {
      return fallback;
    }
    const host = new URL(link).hostname.replace(/^www\./i, "");
    return host || fallback;
  } catch {
    return fallback;
  }
}
