import { REASON_CODES, type ReasonCode } from "./types.ts";

export const RULE_CATALOG: ReadonlyArray<{
  code: ReasonCode;
  title: string;
  message: string;
  kind: "deterministic" | "visual" | "policy";
}> = [
  {
    code: REASON_CODES.dimensions,
    title: "سایز ۱۰۸۰×۱۹۲۰ عمودی",
    message: "سایز عکس باید ۱۰۸۰×۱۹۲۰ و عمودی باشد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.jpeg,
    title: "فرمت JPEG",
    message: "فرمت فایل باید jpeg باشد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.taraLogo,
    title: "لوگوی تارا",
    message: "یکی از لوگوهای رسمی تارا باید در تصویر باشد.",
    kind: "visual",
  },
  {
    code: REASON_CODES.merchantLogo,
    title: "لوگوی فروشگاه",
    message: "لوگوی خود فروشگاه حتما باید در تصویر لحاظ شود.",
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
      "عکس ارسالی تا پایان ساعت کاری همان روز و به مدت ۲۴ تا ۴۸ ساعت استوری می‌شود. این میز زمان‌بندی بله را تنظیم نمی‌کند.",
    kind: "policy",
  },
  {
    code: REASON_CODES.monthlyCap,
    title: "سقف ۱۰ استوری در ماه",
    message: "هر پذیرنده قابلیت ارسال حداکثر ۱۰ استوری را در ماه دارد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.onePhoto,
    title: "یک عکس در هر استوری",
    message: "امکان بارگزاری نهایتا ۱ عکس در هر پارت استوری می‌باشد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.partnerLink,
    title: "لینک پذیرندهٔ آنلاین",
    message: "پذیرندهٔ آنلاین باید لینک سایت یا صفحهٔ مورد نظر را در کپشن پیام بفرستد.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.inPersonCaption,
    title: "کلمهٔ حضوری در کپشن",
    message: "پذیرندهٔ حضوری باید در کپشن پیام ذکر کند «حضوری». اگر لینک سایت در کپشن نباشد، استوری حضوری حساب می‌شود.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.printedPartnerLink,
    title: "لینک سایت روی تصویر حضوری",
    message: "پذیرندهٔ حضوری به هیچ عنوان نباید لینک سایت را در تصویر درج کند.",
    kind: "visual",
  },
  {
    code: REASON_CODES.intakeWindow,
    title: "پنجرهٔ دریافت",
    message: "زمان دریافت استوری‌ها شنبه تا چهارشنبه از ساعت ۹ تا ساعت ۱۳ است.",
    kind: "deterministic",
  },
  {
    code: REASON_CODES.contrast,
    title: "کنتراست لوگوی تارا",
    message: "لوگوی تارا باید از فایل لوگوهای رسمی باشد و با توجه به رنگ بنر روی تصویر مشخص باشد.",
    kind: "visual",
  },
  {
    code: REASON_CODES.baleIgLink,
    title: "بدون لینک بله و اینستاگرام",
    message: "لینک بله و اینستاگرام به هیچ عنوان در استوری‌ها قید نشود.",
    kind: "visual",
  },
];

export const MESSAGES: Record<ReasonCode, string> = {
  [REASON_CODES.dimensions]: "سایز عکس باید ۱۰۸۰×۱۹۲۰ و عمودی باشد.",
  [REASON_CODES.jpeg]: "فرمت فایل باید jpeg باشد.",
  [REASON_CODES.fileSize]: "حجم عکس انتخاب شده باید کمتر از ۱ مگابایت باشد.",
  [REASON_CODES.taraLogo]: "یکی از لوگوهای رسمی تارا باید در تصویر باشد.",
  [REASON_CODES.merchantLogo]: "لوگوی خود فروشگاه حتما باید در تصویر لحاظ شود.",
  [REASON_CODES.duration]:
    "یادآوری سیاست: عکس ارسالی تا پایان ساعت کاری همان روز و به مدت ۲۴ تا ۴۸ ساعت استوری می‌شود.",
  [REASON_CODES.monthlyCap]: "هر پذیرنده قابلیت ارسال حداکثر ۱۰ استوری را در ماه دارد.",
  [REASON_CODES.onePhoto]: "امکان بارگزاری نهایتا ۱ عکس در هر پارت استوری می‌باشد.",
  [REASON_CODES.partnerLink]: "پذیرندهٔ آنلاین باید لینک سایت یا صفحهٔ مورد نظر را در کپشن پیام بفرستد.",
  [REASON_CODES.inPersonCaption]:
    "پذیرندهٔ حضوری باید در کپشن پیام ذکر کند «حضوری». اگر لینک سایت در کپشن نباشد، استوری حضوری حساب می‌شود.",
  [REASON_CODES.printedPartnerLink]: "پذیرندهٔ حضوری به هیچ عنوان نباید لینک سایت را در تصویر درج کند.",
  [REASON_CODES.intakeWindow]: "زمان دریافت استوری‌ها شنبه تا چهارشنبه از ساعت ۹ تا ساعت ۱۳ است.",
  [REASON_CODES.contrast]:
    "لوگوی تارا باید از فایل لوگوهای رسمی باشد و با توجه به رنگ بنر روی تصویر مشخص باشد.",
  [REASON_CODES.baleIgLink]: "لینک بله و اینستاگرام به هیچ عنوان در استوری‌ها قید نشود.",
  [REASON_CODES.uncertain]: "نتیجهٔ بررسی نامطمئن است؛ استوری تأیید نشد.",
};

export function dimensionsMessage(width: number, height: number): string {
  return `ابعاد دریافتی ${width} × ${height} است. سایز عکس باید ۱۰۸۰×۱۹۲۰ و عمودی باشد.`;
}

export function catalogByCode(code: ReasonCode) {
  return RULE_CATALOG.find((row) => row.code === code);
}
