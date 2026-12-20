export const APPROVE_REPLY = "✅ استوری شما تأیید شد.";

export function rejectReply(reason: string): string {
  const body = reason.trim() || "دلیل رد ثبت نشده است.";
  return `❌ استوری شما به دلیل زیر تأیید نشد.\n${body}\nلطفاً پس از اصلاح، دوباره ارسال کنید.`;
}

export function replyText(decision: "approved" | "rejected", reason: string): string {
  return decision === "approved" ? APPROVE_REPLY : rejectReply(reason);
}
