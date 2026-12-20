import { REASON_CODES, type ReasonCode } from "./types.ts";

export const RULE_CATALOG: ReadonlyArray<{
  code: ReasonCode;
  title: string;
  message: string;
  kind: "deterministic" | "visual" | "policy";
}> = [
  {
    code: REASON_CODES.dimensions,
    title: "ابعاد ۱۰۸۰×۱۹۲۰",
    message: "عرض ۱۰۸۰ و ارتفاع ۱۹۲۰ پیکسل لازم است.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.jpeg,
    title: "فرمت JPEG",
    message: "فرمت فایل باید JPEG باشد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.taraLogo,
    title: "لوگوی تارا",
    message: "لوگوی تارا باید در تصویر باشد.",
    kind: "visual",
  },
  {
    code: REASON_CODES.merchantLogo,
    title: "لوگوی پذیرنده",
    message: "لوگوی پذیرنده باید جدا از لوگوی تارا در تصویر باشد.",
    kind: "visual",
  },
  {
    code: REASON_CODES.fileSize,
    title: "حجم کمتر از ۱ مگابایت",
    message: "حجم عکس انتخاب شده باید کمتر از ۱ مگابایت باشد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.duration,
    title: "مدت نمایش استوری",
    message:
      "استوری باید تا پایان همان روز کاری و به‌مدت ۲۴ تا ۴۸ ساعت نمایش داده شود. این میز زمان‌بندی بله را تنظیم نمی‌کند.",
    kind: "policy",
  },
  {
    code: REASON_CODES.monthlyCap,
    title: "سقف ۱۰ استوری در ماه",
    message: "هر پذیرنده حداکثر ۱۰ استوری در ماه تقویمی می‌تواند ارسال کند.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.onePhoto,
    title: "یک عکس در هر استوری",
    message: "در هر استوری فقط یک عکس مجاز است.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.partnerLink,
    title: "لینک پذیرندهٔ آنلاین",
    message: "پذیرندهٔ آنلاین باید لینک سایت یا صفحه را در ارسال درج کند.",
    kind: "visual",
  },
  {
    code: REASON_CODES.intakeWindow,
    title: "پنجرهٔ دریافت",
    message: "ارسال استوری فقط شنبه تا چهارشنبه، ۹ تا ۱۳ به وقت تهران پذیرفته می‌شود.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.contrast,
    title: "کنتراست لوگوی تارا",
    message: "روی زمینهٔ تیره لوگوی روشن تارا و روی زمینهٔ روشن لوگوی تیره لازم است.",
    kind: "visual",
  },
  {
    code: REASON_CODES.baleIgLink,
    title: "بدون لینک بله و اینستاگرام",
    message: "لینک بله یا اینستاگرام روی استوری مجاز نیست.",
    kind: "visual",
  },
];

export const MESSAGES: Record<ReasonCode, string> = {
  [REASON_CODES.dimensions]: "عرض ۱۰۸۰ و ارتفاع ۱۹۲۰ پیکسل لازم است.",
  [REASON_CODES.jpeg]: "فرمت فایل باید JPEG باشد.",
  [REASON_CODES.fileSize]: "حجم عکس انتخاب شده باید کمتر از ۱ مگابایت باشد.",
  [REASON_CODES.taraLogo]: "لوگوی تارا در تصویر دیده نشد.",
  [REASON_CODES.merchantLogo]: "لوگوی پذیرنده در تصویر دیده نشد.",
  [REASON_CODES.duration]:
    "یادآوری سیاست: استوری تا پایان همان روز کاری و ۲۴ تا ۴۸ ساعت نمایش داده شود.",
  [REASON_CODES.monthlyCap]: "هر پذیرنده حداکثر ۱۰ استوری در ماه تقویمی می‌تواند ارسال کند.",
  [REASON_CODES.onePhoto]: "در هر استوری فقط یک عکس مجاز است.",
  [REASON_CODES.partnerLink]: "پذیرندهٔ آنلاین باید لینک سایت یا صفحه را در ارسال درج کند.",
  [REASON_CODES.intakeWindow]:
    "ارسال استوری فقط شنبه تا چهارشنبه، ۹ تا ۱۳ به وقت تهران پذیرفته می‌شود.",
  [REASON_CODES.contrast]:
    "روی زمینهٔ تیره لوگوی روشن تارا و روی زمینهٔ روشن لوگوی تیره لازم است.",
  [REASON_CODES.baleIgLink]: "لینک بله یا اینستاگرام روی استوری مجاز نیست.",
  [REASON_CODES.uncertain]: "نتیجهٔ بررسی نامطمئن است؛ استوری تأیید نشد.",
};

export function dimensionsMessage(width: number, height: number): string {
  return `ابعاد دریافتی ${width} × ${height} است. عرض ۱۰۸۰ و ارتفاع ۱۹۲۰ پیکسل لازم است.`;
}

export function catalogByCode(code: ReasonCode) {
  return RULE_CATALOG.find((row) => row.code === code);
}
