import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateStory } from "../src/engine.ts";
import { hasBannedBaleOrInstagramUrl } from "../src/links.ts";
import { REASON_CODES, type StoryQcInput, type VisualCheckResult } from "../src/types.ts";
import { inIntakeWindow } from "../src/window.ts";
import { jpegWithSize, pngWithSize, validStoryJpeg } from "./jpeg-fixture.ts";

const PASS_VISUAL: VisualCheckResult = {
  taraLogo: "pass",
  merchantLogo: "pass",
  contrast: "pass",
  printedLinks: "pass",
};

/** Saturday 19 Dec 2026 10:00 Asia/Tehran = 06:30 UTC. */
const SAT_10 = new Date("2026-12-19T06:30:00Z");

function base(overrides: Partial<StoryQcInput> = {}): StoryQcInput {
  return {
    bytes: validStoryJpeg(),
    submittedAt: SAT_10,
    caption: "فروش ویژه https://shop.example.com",
    link: "https://shop.example.com",
    photoCount: 1,
    merchantKey: "shop.example.com",
    priorStoriesThisMonth: 0,
    visual: PASS_VISUAL,
    ...overrides,
  };
}

function codes(input: StoryQcInput) {
  return evaluateStory(input)
    .findings.filter((f) => f.severity !== "note")
    .map((f) => f.code);
}

describe("file size", () => {
  it("accepts 999_999 bytes", () => {
    const bytes = jpegWithSize(1080, 1920, 999_999 - jpegWithSize(1080, 1920).byteLength);
    assert.equal(bytes.byteLength, 999_999);
    assert.equal(evaluateStory(base({ bytes })).verdict, "approve");
  });

  it("rejects 1_000_000 bytes", () => {
    const header = jpegWithSize(1080, 1920);
    const bytes = jpegWithSize(1080, 1920, 1_000_000 - header.byteLength);
    assert.equal(bytes.byteLength, 1_000_000);
    const result = evaluateStory(base({ bytes }));
    assert.equal(result.verdict, "reject");
    assert.ok(codes(base({ bytes })).includes(REASON_CODES.fileSize));
    assert.match(result.primaryReason ?? "", /۱ مگابایت/);
  });
});

describe("jpeg format", () => {
  it("rejects PNG even at 1080×1920", () => {
    const result = evaluateStory(base({ bytes: pngWithSize(1080, 1920) }));
    assert.equal(result.verdict, "reject");
    assert.ok(codes(base({ bytes: pngWithSize(1080, 1920) })).includes(REASON_CODES.jpeg));
  });

  it("rejects unknown bytes", () => {
    assert.ok(codes(base({ bytes: Uint8Array.from([0, 1, 2, 3, 4]) })).includes(REASON_CODES.jpeg));
  });
});

describe("1080×1920 portrait", () => {
  it("accepts exact 1080×1920 JPEG", () => {
    assert.equal(evaluateStory(base()).verdict, "approve");
  });

  it("rejects 1080×1919", () => {
    const bytes = jpegWithSize(1080, 1919);
    assert.ok(codes(base({ bytes })).includes(REASON_CODES.dimensions));
    assert.match(evaluateStory(base({ bytes })).primaryReason ?? "", /1080 × 1919/);
  });

  it("rejects landscape 1920×1080", () => {
    assert.ok(codes(base({ bytes: jpegWithSize(1920, 1080) })).includes(REASON_CODES.dimensions));
  });
});

describe("intake window Saturday–Wednesday 09:00–13:00 Tehran", () => {
  it("allows Saturday 09:00", () => {
    assert.equal(inIntakeWindow(new Date("2026-12-19T05:30:00Z")), true);
  });

  it("rejects Saturday 08:59", () => {
    const at = new Date("2026-12-19T05:29:00Z");
    assert.equal(inIntakeWindow(at), false);
    assert.ok(codes(base({ submittedAt: at })).includes(REASON_CODES.intakeWindow));
  });

  it("allows Wednesday 12:59", () => {
    assert.equal(inIntakeWindow(new Date("2026-12-16T09:29:00Z")), true);
  });

  it("rejects Wednesday 13:00", () => {
    const at = new Date("2026-12-16T09:30:00Z");
    assert.equal(inIntakeWindow(at), false);
    assert.ok(codes(base({ submittedAt: at })).includes(REASON_CODES.intakeWindow));
  });

  it("rejects Thursday", () => {
    const at = new Date("2026-12-17T06:30:00Z");
    assert.equal(inIntakeWindow(at), false);
    assert.ok(codes(base({ submittedAt: at })).includes(REASON_CODES.intakeWindow));
  });

  it("rejects Friday", () => {
    assert.equal(inIntakeWindow(new Date("2026-12-18T06:30:00Z")), false);
  });
});

describe("10 stories per calendar month", () => {
  it("allows the 10th story", () => {
    assert.equal(evaluateStory(base({ priorStoriesThisMonth: 9 })).verdict, "approve");
  });

  it("rejects the 11th", () => {
    const result = evaluateStory(base({ priorStoriesThisMonth: 10 }));
    assert.equal(result.verdict, "reject");
    assert.ok(codes(base({ priorStoriesThisMonth: 10 })).includes(REASON_CODES.monthlyCap));
  });
});

describe("no Bale or Instagram URL", () => {
  it("detects instagram.com and bale.ai hosts", () => {
    assert.equal(hasBannedBaleOrInstagramUrl("see instagram.com/shop"), true);
    assert.equal(hasBannedBaleOrInstagramUrl("https://www.instagram.com/x"), true);
    assert.equal(hasBannedBaleOrInstagramUrl("https://instagr.am/x"), true);
    assert.equal(hasBannedBaleOrInstagramUrl("https://ble.ir/join"), true);
    assert.equal(hasBannedBaleOrInstagramUrl("https://tapi.bale.ai/bot"), true);
    assert.equal(hasBannedBaleOrInstagramUrl("https://shop.example.com"), false);
  });

  it("rejects a caption with an Instagram URL", () => {
    const caption = "صفحه ما https://instagram.com/shop";
    const result = evaluateStory(base({ caption, link: "https://instagram.com/shop" }));
    assert.equal(result.verdict, "reject");
    assert.ok(codes(base({ caption, link: "https://instagram.com/shop" })).includes(REASON_CODES.baleIgLink));
  });

  it("rejects a Bale link in the caption", () => {
    const caption = "گروه https://ble.ir/foo";
    assert.ok(codes(base({ caption, link: "" })).includes(REASON_CODES.baleIgLink));
  });
});

describe("one photo and fail-closed visual", () => {
  it("rejects albums", () => {
    assert.ok(codes(base({ photoCount: 2 })).includes(REASON_CODES.onePhoto));
  });

  it("rejects uncertain visual checks", () => {
    const result = evaluateStory(
      base({
        visual: {
          taraLogo: "uncertain",
          merchantLogo: "pass",
          contrast: "pass",
          printedLinks: "pass",
        },
      }),
    );
    assert.equal(result.verdict, "reject");
    assert.match(result.primaryReason ?? "", /نامطمئن/);
  });
});
