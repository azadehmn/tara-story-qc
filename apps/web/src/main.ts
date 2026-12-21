import "./styles.css";
import {
  JALALI_MONTHS,
  JALALI_WEEKDAYS,
  isoFromJalali,
  jalaliFromIso,
  jalaliMonthLength,
  saturdayIndex,
  shiftJalaliMonth,
} from "./jalali";

interface QcItem {
  code: string;
  message: string;
  source: string;
  severity: string;
}

interface Story {
  id: string;
  brand: string;
  title: string;
  link: string;
  day: string;
  submittedAt: number;
  imageUrl: string;
  status: "checking" | "ai_approved" | "ai_rejected" | "approved" | "rejected";
  qc: QcItem[];
  primaryReason: string | null;
  aiVerdict: string | null;
  operatorNote: string;
  operatorDecision: "approved" | "rejected" | null;
  replyStatus: string | null;
  replyLabel: string;
  canOverride: boolean;
  canResend: boolean;
  currentDecision: "approved" | "rejected" | null;
}

interface ReasonRow {
  code: string;
  title: string;
  message: string;
  kind: string;
  failCount: number;
}

interface State {
  status: string;
  today: string;
  items: Story[];
  reasons: ReasonRow[];
}

type Tab = "all" | "ai_approved" | "ai_rejected" | "approved" | "rejected";

const fa = new Intl.NumberFormat("fa-IR");
const faYear = new Intl.NumberFormat("fa-IR", { useGrouping: false });
const tabOrder: Tab[] = ["all", "ai_approved", "ai_rejected", "approved", "rejected"];
const statIcons: Record<string, string> = {
  all:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 13h5"/></svg>',
  approved:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12.5 9.5 17 19 7.5"/></svg>',
  rejected:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  ai_approved:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12.5 9.5 17 19 7.5"/></svg>',
  ai_rejected:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 7l10 10M17 7 7 17"/></svg>',
};
const labels: Record<Tab, string> = {
  all: "همه استوری‌ها",
  ai_approved: "تأیید هوش مصنوعی",
  ai_rejected: "رد هوش مصنوعی",
  approved: "تأیید توسط اپراتور",
  rejected: "رد توسط اپراتور",
};

function matchesTab(item: Story, key: Tab): boolean {
  if (key === "all") {
    return true;
  }
  return item.status === key;
}

function canReview(story: Story): boolean {
  return story.canOverride && !story.operatorDecision;
}

const $ = (id: string) => document.getElementById(id)!;

let state: State = { status: "در حال بارگذاری…", today: "", items: [], reasons: [] };
let tab: Tab = "all";
const selected = new Set<string>();
let noticeTimer = 0;
let openMenu = "";
let filterOpen = false;
let statusFilter = "all";
let statusDraft = "all";
let pendingZip: { blob: Blob; name: string; count: number } | null = null;
let pendingExcel: { blob: Blob; name: string; count: number } | null = null;
let pendingApprove: string[] = [];
let calendarOpen = false;
let calendarView: { jy: number; jm: number } | null = null;
let rulesMenuOpen = false;
let rulesView = false;

function escapeHtml(value: string): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char] ?? char;
  });
}

function uuid(): string {
  return crypto.randomUUID();
}

function announce(message: string, tone: "info" | "success" | "error" = "info"): void {
  const notice = $("notice");
  notice.textContent = message;
  notice.className = tone === "info" ? "" : tone;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    notice.textContent = "";
    notice.className = "";
  }, 4700);
}

function persianDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value || "";
  }
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tehran",
  }).format(new Date(`${value}T12:00:00+03:30`));
}

function persianDayAndTime(at: Date): { date: string; time: string } {
  return {
    date: new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(at),
    time: new Intl.DateTimeFormat("fa-IR", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(at),
  };
}

function persianDateTime(at: Date): string {
  const when = persianDayAndTime(at);
  return `${when.date} ${when.time}`;
}

function whenHtml(submittedAt: number): string {
  return `<span class="when" dir="ltr">${escapeHtml(persianDateTime(new Date(submittedAt * 1000)))}</span>`;
}

function renderCalendar(): void {
  const iso = dayFilter();
  const selected = jalaliFromIso(iso);
  if (!selected) {
    return;
  }
  if (!calendarView) {
    calendarView = { jy: selected.jy, jm: selected.jm };
  }
  const { jy, jm } = calendarView;
  const firstIso = isoFromJalali(jy, jm, 1);
  const blanks = saturdayIndex(firstIso);
  const length = jalaliMonthLength(jy, jm);
  const cells = [
    ...Array.from({ length: blanks }, () => `<span class="day-empty"></span>`),
    ...Array.from({ length }, (_, index) => {
      const jd = index + 1;
      const cellIso = isoFromJalali(jy, jm, jd);
      const pressed = cellIso === iso;
      return `<button type="button" data-iso="${cellIso}" aria-pressed="${pressed}">${fa.format(jd)}</button>`;
    }),
  ];
  $("dayPanel").innerHTML = `<div class="day-panel-head">
      <button type="button" data-month="-1" aria-label="ماه قبل">‹</button>
      <strong>${JALALI_MONTHS[jm - 1] ?? ""} ${faYear.format(jy)}</strong>
      <button type="button" data-month="1" aria-label="ماه بعد">›</button>
    </div>
    <div class="day-week">${JALALI_WEEKDAYS.map((day) => `<span>${day}</span>`).join("")}</div>
    <div class="day-grid">${cells.join("")}</div>`;
}

function syncDayControl(): void {
  const dayInput = $("day") as HTMLInputElement;
  if (!dayInput.value && state.today) {
    dayInput.value = state.today;
  }
  const iso = dayFilter();
  $("dayLabel").textContent = persianDate(iso);
  $("dayToggle").setAttribute("aria-label", `تاریخ ${persianDate(iso)}`);
  $("dayToggle").setAttribute("aria-expanded", String(calendarOpen));
  $("dayPanel").hidden = !calendarOpen;
  if (calendarOpen) {
    renderCalendar();
  }
}

function setSelectedDay(iso: string): void {
  ($("day") as HTMLInputElement).value = iso;
  selected.clear();
  openMenu = "";
  calendarOpen = false;
  calendarView = null;
  render();
}

function dayFilter(): string {
  return ($("day") as HTMLInputElement).value || state.today;
}

function daily(): Story[] {
  const day = dayFilter();
  return state.items.filter((item) => item.day === day);
}

function filtered(): Story[] {
  const q = ($("search") as HTMLInputElement).value.trim().toLocaleLowerCase("fa");
  return daily().filter((item) => {
    if (!matchesTab(item, tab)) {
      return false;
    }
    if (tab === "all" && statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }
    if (!q) {
      return true;
    }
    return `${item.title} ${item.brand} ${item.id}`.toLocaleLowerCase("fa").includes(q);
  });
}

function counts() {
  const items = daily();
  return {
    all: items.length,
    ai_approved: items.filter((i) => matchesTab(i, "ai_approved")).length,
    ai_rejected: items.filter((i) => matchesTab(i, "ai_rejected")).length,
    approved: items.filter((i) => matchesTab(i, "approved")).length,
    rejected: items.filter((i) => matchesTab(i, "rejected")).length,
  };
}

function chip(story: Story): string {
  if (story.operatorDecision === "approved") {
    return `<span class="chip approved">تأیید توسط اپراتور</span>`;
  }
  if (story.operatorDecision === "rejected") {
    return `<span class="chip rejected">رد توسط اپراتور</span>`;
  }
  if (story.aiVerdict === "approve") {
    return `<span class="chip approved">تأیید هوش مصنوعی</span>`;
  }
  if (story.aiVerdict === "reject") {
    return `<span class="chip rejected">رد هوش مصنوعی</span>`;
  }
  return `<span class="chip">در حال بررسی</span>`;
}

function qcBox(story: Story): string {
  const blocking = story.qc.filter((row) => row.severity !== "note");
  if (!blocking.length) {
    return `<div class="qc-reasons ok"><strong>نتیجهٔ بررسی خودکار</strong><ul><li>مشخصات فایل و بررسی بصری تأیید شد.</li></ul></div>`;
  }
  const shown = blocking.slice(0, 2);
  const more =
    blocking.length > 2
      ? `<button class="qc-more" type="button" data-action="detail" data-id="${escapeHtml(story.id)}">مشاهده سایر دلایل</button>`
      : "";
  return `<div class="qc-reasons"><strong>نتیجهٔ بررسی خودکار</strong><ul>${shown
    .map((row) => `<li>${escapeHtml(row.message)}</li>`)
    .join("")}</ul>${more}</div>`;
}

function rowMenu(story: Story): string {
  const open = openMenu === story.id;
  return `<div class="row-tools">
    <button class="row-download" type="button" data-action="download-now" data-id="${escapeHtml(story.id)}" data-tip="دانلود عکس" aria-label="دانلود عکس">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v11"/><path d="m8 11 4 4 4-4"/><path d="M5 19h14"/></svg>
    </button>
    <div class="row-menu">
      <button class="row-menu-btn" type="button" data-menu="${escapeHtml(story.id)}" aria-label="گزینه‌های ${escapeHtml(story.brand)}" aria-expanded="${open}">⋯</button>
      <div class="row-menu-list" ${open ? "" : "hidden"}>
        <button type="button" data-action="detail" data-id="${escapeHtml(story.id)}">جزئیات</button>
        <button type="button" data-action="download" data-id="${escapeHtml(story.id)}">دانلود عکس</button>
      </div>
    </div>
  </div>`;
}

function storyCard(story: Story): string {
  const canAct = canReview(story) && (tab === "ai_approved" || tab === "ai_rejected");
  return `<article class="card">
        <button class="thumb" type="button" data-action="detail" data-id="${escapeHtml(story.id)}">
          <img alt="" src="${escapeHtml(story.imageUrl)}" />
        </button>
        <div class="info"><h3>${escapeHtml(story.brand)}</h3><p class="caption">${escapeHtml(story.title || "بدون کپشن")}</p><div class="status-row">${chip(story)}</div></div>
        <p class="image-reference">شناسه · <bdi>${escapeHtml(story.id)}</bdi></p>
        ${tab === "approved" ? "" : qcBox(story)}
        <p class="reply-line">${escapeHtml(story.replyLabel || "هنوز پاسخی ارسال نشده")}</p>
        <div class="card-actions">
          <button data-action="detail" data-id="${escapeHtml(story.id)}">جزئیات</button>
          ${canAct ? `<button class="primary" data-action="approved" data-id="${escapeHtml(story.id)}">تأیید</button>` : ""}
          ${canAct ? `<button class="danger" data-action="rejected" data-id="${escapeHtml(story.id)}">رد</button>` : ""}
        </div>
      </article>`;
}

function storyTile(story: Story): string {
  return `<article class="story-tile">
    <header class="story-tile-head">
      <div class="story-tile-name">
        <button class="story-tile-thumb" type="button" data-action="detail" data-id="${escapeHtml(story.id)}">
          <img alt="" src="${escapeHtml(story.imageUrl)}" />
        </button>
        <strong>${escapeHtml(story.brand)}</strong>
      </div>
      ${rowMenu(story)}
    </header>
    <dl class="story-tile-rows">
      <div><dt>کپشن</dt><dd>${escapeHtml(story.title || "بدون کپشن")}</dd></div>
      <div><dt>وضعیت</dt><dd>${chip(story)}</dd></div>
      <div><dt>تاریخ</dt><dd>${whenHtml(story.submittedAt)}</dd></div>
      <div><dt>شناسه</dt><dd><bdi>${escapeHtml(story.id)}</bdi></dd></div>
    </dl>
  </article>`;
}

function storyTable(items: Story[]): string {
  return `<div class="story-table-wrap"><table class="story-table">
    <thead><tr><th>عکس</th><th>برند</th><th>کپشن</th><th>تاریخ</th><th></th></tr></thead>
    <tbody>${items
      .map(
        (story) => `<tr>
          <td><button class="row-thumb" type="button" data-action="detail" data-id="${escapeHtml(story.id)}"><img alt="" src="${escapeHtml(story.imageUrl)}" /></button></td>
          <td><strong>${escapeHtml(story.brand)}</strong><div class="row-id"><bdi>${escapeHtml(story.id)}</bdi></div></td>
          <td class="row-caption"><div>${escapeHtml(story.title || "بدون کپشن")}</div><div class="row-status">${chip(story)}</div></td>
          <td class="row-when">${whenHtml(story.submittedAt)}</td>
          <td class="row-actions">${rowMenu(story)}</td>
        </tr>`,
      )
      .join("")}</tbody>
  </table></div>
  <div class="story-cards">${items.map((story) => storyTile(story)).join("")}</div>`;
}

function render(): void {
  $("summary").textContent = state.status;
  const n = counts();
  $("stats").innerHTML = [
    ["همه", n.all, "all"],
    ["تأیید هوش مصنوعی", n.ai_approved, "ai_approved"],
    ["رد هوش مصنوعی", n.ai_rejected, "ai_rejected"],
    ["تأیید اپراتور", n.approved, "approved"],
    ["رد اپراتور", n.rejected, "rejected"],
  ]
    .map(
      ([label, value, tone]) =>
        `<div class="stat ${tone}"><span class="stat-icon" aria-hidden="true">${statIcons[String(tone)]}</span><span class="stat-label">${label}</span><strong>${fa.format(Number(value))}</strong></div>`,
    )
    .join("");

  $("tabs").innerHTML = tabOrder
    .map(
      (key) =>
        `<button data-tab="${key}" aria-pressed="${!rulesView && key === tab}">${labels[key]} <span class="count">${fa.format(n[key])}</span></button>`,
    )
    .join("");

  syncDayControl();

  const bulk = $("bulk");
  const toolbar = document.querySelector(".toolbar") as HTMLElement;
  bulk.hidden = rulesView || (tab !== "ai_approved" && tab !== "ai_rejected");
  toolbar.hidden = rulesView;
  toolbar.classList.toggle("list-mode", tab === "all" && !rulesView);
  $("avatarToggle").setAttribute("aria-expanded", String(rulesMenuOpen));
  $("rulesMenu").hidden = !rulesMenuOpen;
  $("filterToggle").hidden = tab !== "all";
  document.querySelector(".filter-wrap")?.toggleAttribute("hidden", tab !== "all");
  $("listActions").hidden = tab !== "all";
  $("filterPanel").hidden = tab !== "all" || !filterOpen;
  $("filterToggle").setAttribute("aria-expanded", String(tab === "all" && filterOpen));
  $("filterToggle").classList.toggle("active", statusFilter !== "all");
  ($("statusFilter") as HTMLSelectElement).value = filterOpen ? statusDraft : statusFilter;
  ($("search") as HTMLInputElement).placeholder = tab === "all" ? "جستجو..." : "جستجوی برند یا کپشن";

  if (rulesView) {
    $("shown").textContent = "قواعد پذیرنده · شمارش موارد ناموفق در آرشیو";
    $("grid").classList.remove("table-mode");
    $("grid").innerHTML = `<table class="reasons-table"><thead><tr><th>قاعده</th><th>نوع</th><th>متن پاسخ</th><th>موارد</th></tr></thead><tbody>${state.reasons
      .map(
        (row) =>
          `<tr><td>${escapeHtml(row.title)}</td><td>${row.kind === "deterministic" ? "قطعی" : row.kind === "visual" ? "بصری" : "سیاست"}</td><td>${escapeHtml(row.message)}</td><td>${fa.format(row.failCount)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
    return;
  }

  const items = filtered();
  ($("downloadAll") as HTMLButtonElement).disabled = tab !== "all" || items.length === 0;
  ($("exportExcel") as HTMLButtonElement).disabled = tab !== "all" || approvedForExport().length === 0;
  $("shown").textContent = `نمایش ${fa.format(items.length)} از ${fa.format(daily().length)} استوری ${persianDate(dayFilter())} · ${labels[tab]}`;
  $("grid").classList.toggle("table-mode", tab === "all");
  if (!items.length) {
    $("grid").innerHTML = `<p class="empty">موردی در این نما نیست.</p>`;
    syncBulk();
    return;
  }
  $("grid").innerHTML = tab === "all" ? storyTable(items) : items.map((story) => storyCard(story)).join("");
  syncBulk();
}

function reviewableIds(): string[] {
  if (tab !== "ai_approved" && tab !== "ai_rejected") {
    return [];
  }
  return filtered()
    .filter((story) => canReview(story))
    .map((story) => story.id);
}

function syncBulk(): void {
  const enabled = reviewableIds().length > 0;
  ($("approve") as HTMLButtonElement).disabled = !enabled;
  ($("reject") as HTMLButtonElement).disabled = !enabled;
}

function storyById(id: string): Story | undefined {
  return state.items.find((item) => item.id === id);
}

function dialogEl(): HTMLDialogElement {
  return $("dialog") as HTMLDialogElement;
}

function openDialog(kind: string, html: string): HTMLDialogElement {
  const dialog = dialogEl();
  if (dialog.open) {
    dialog.close();
  }
  dialog.className = kind;
  dialog.innerHTML = html;
  dialog.showModal();
  return dialog;
}

function showSuccess(message: string): void {
  openDialog(
    "dialog-status",
    `<div class="status-dialog">
      <span class="status-icon success" aria-hidden="true">✓</span>
      <strong>موفق</strong>
      <p>${escapeHtml(message)}</p>
      <button class="primary" type="button" data-close>باشه</button>
    </div>`,
  );
}

function openDetail(id: string): void {
  const story = storyById(id);
  if (!story) {
    return;
  }
  const canAct = canReview(story);
  const dialog = openDialog(
    "",
    `<div class="dialog-head">
      <div>
        <strong>جزئیات استوری</strong>
        <p class="dialog-desc">${escapeHtml(story.brand)}</p>
      </div>
      <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
    </div>
    <div class="detail">
      <div class="thumb"><img alt="" src="${escapeHtml(story.imageUrl)}" /></div>
      <section>
        <div class="detail-meta">
          <div><span>برند</span><strong>${escapeHtml(story.brand)}</strong></div>
          <div><span>تاریخ</span><strong>${escapeHtml(persianDate(story.day))}</strong></div>
          <div><span>وضعیت</span><strong>${chip(story)}</strong></div>
          <div><span>لینک مقصد</span><strong>${story.link ? `<a href="${escapeHtml(story.link)}" rel="noopener noreferrer" target="_blank">باز کردن لینک</a>` : "ثبت نشده"}</strong></div>
          <div class="detail-caption"><span>کپشن</span><strong>${escapeHtml(story.title || "بدون کپشن")}</strong></div>
        </div>
        ${
          tab === "approved"
            ? ""
            : `<h3>نتیجهٔ بررسی خودکار</h3>
        ${
          story.qc.length
            ? `<ul class="qc-list">${story.qc.map((row) => `<li class="${escapeHtml(row.severity)}">${escapeHtml(row.message)}</li>`).join("")}</ul>`
            : "<p>نتیجهٔ QC ثبت نشده.</p>"
        }`
        }
        <p class="reply-note">${escapeHtml(story.replyLabel || "هنوز پاسخی ارسال نشده")}</p>
      </section>
    </div>
    <footer class="dialog-foot">
      <button type="button" data-close>بستن</button>
      <button type="button" data-action="download" data-id="${escapeHtml(story.id)}">دانلود عکس</button>
      ${canAct ? `<button data-decision="rejected" class="danger" data-id="${escapeHtml(story.id)}">رد</button><button data-decision="approved" class="primary" data-id="${escapeHtml(story.id)}">تأیید</button>` : ""}
    </footer>`,
  );
  dialog.focus();
}

function closeDialog(): void {
  const dialog = dialogEl();
  if (dialog.open) {
    dialog.close();
  }
  dialog.className = "";
  dialog.innerHTML = "";
}

function imageName(story: Story): string {
  const fromUrl = story.imageUrl.split("/").pop() || "";
  return fromUrl || `${story.id}.jpeg`;
}

function promptDownload(id: string): void {
  const story = storyById(id);
  if (!story) {
    return;
  }
  openMenu = "";
  openDialog(
    "dialog-form",
    `<div class="dialog-head">
      <div>
        <strong>دانلود عکس</strong>
        <p class="dialog-desc">${escapeHtml(story.brand)}</p>
      </div>
      <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
    </div>
    <div class="download-confirm">
      <p>آیا از دانلود عکس مطمئن هستید؟</p>
    </div>
    <footer class="dialog-foot">
      <button type="button" data-close>انصراف</button>
      <button class="primary" type="button" data-confirm-download="${escapeHtml(story.id)}">دانلود</button>
    </footer>`,
  );
}

function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadStory(id: string): Promise<void> {
  const story = storyById(id);
  if (!story) {
    announce("دانلود عکس انجام نشد.", "error");
    return;
  }
  try {
    const response = await fetch(story.imageUrl);
    if (!response.ok) {
      throw new Error("دانلود عکس انجام نشد.");
    }
    saveBlob(await response.blob(), imageName(story));
    closeDialog();
    announce("عکس دانلود شد.", "success");
  } catch (error) {
    announce(error instanceof Error ? error.message : "دانلود عکس انجام نشد.", "error");
  }
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatBytes(parts: Array<Uint8Array | number[]>): Uint8Array {
  const normalized = parts.map((part) => (part instanceof Uint8Array ? part : Uint8Array.from(part)));
  const out = new Uint8Array(normalized.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of normalized) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u16(value: number): number[] {
  return [value & 255, (value >>> 8) & 255];
}

function u32(value: number): number[] {
  return [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255];
}

function zipStore(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = concatBytes([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(file.data.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      name,
      file.data,
    ]);
    const central = concatBytes([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(file.data.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = concatBytes([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralSize),
    u32(offset),
    u16(0),
  ]);
  const packed = new Uint8Array(offset + centralSize + end.length);
  let cursor = 0;
  for (const part of [...locals, ...centrals, end]) {
    packed.set(part, cursor);
    cursor += part.length;
  }
  return new Blob([packed], { type: "application/zip" });
}

async function promptDownloadAll(): Promise<void> {
  const items = filtered();
  if (!items.length) {
    announce("عکسی برای دانلود نیست.", "error");
    return;
  }
  const button = $("downloadAll") as HTMLButtonElement;
  button.disabled = true;
  try {
    const used = new Set<string>();
    const files: Array<{ name: string; data: Uint8Array }> = [];
    for (const story of items) {
      const response = await fetch(story.imageUrl);
      if (!response.ok) {
        throw new Error("خواندن عکس انجام نشد");
      }
      let name = imageName(story);
      if (used.has(name)) {
        name = `${story.id}-${name}`;
      }
      used.add(name);
      files.push({ name, data: new Uint8Array(await response.arrayBuffer()) });
    }
    const jalali = jalaliFromIso(dayFilter());
    const zipDay = jalali
      ? `${jalali.jy}-${String(jalali.jm).padStart(2, "0")}-${String(jalali.jd).padStart(2, "0")}`
      : dayFilter();
    pendingZip = {
      blob: zipStore(files),
      name: `stories-${zipDay}.zip`,
      count: files.length,
    };
    openDialog(
      "dialog-form",
      `<div class="dialog-head">
        <div>
          <strong>دانلود همه عکس‌ها</strong>
          <p class="dialog-desc">${fa.format(files.length)} عکس در یک فایل ZIP</p>
        </div>
        <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
      </div>
      <div class="download-confirm">
        <p>آیا از دانلود همه عکس‌ها مطمئن هستید؟</p>
      </div>
      <footer class="dialog-foot">
        <button type="button" data-close>انصراف</button>
        <button class="primary" type="button" data-confirm-download-all>دانلود</button>
      </footer>`,
    );
  } catch (error) {
    pendingZip = null;
    announce(error instanceof Error ? error.message : "آماده‌سازی دانلود انجام نشد.", "error");
  } finally {
    button.disabled = filtered().length === 0;
  }
}

function downloadAll(): void {
  if (!pendingZip) {
    announce("دانلود همه عکس‌ها انجام نشد.", "error");
    return;
  }
  try {
    saveBlob(pendingZip.blob, pendingZip.name);
    const count = pendingZip.count;
    pendingZip = null;
    closeDialog();
    announce(`${fa.format(count)} عکس در یک فایل دانلود شد.`, "success");
  } catch (error) {
    announce(error instanceof Error ? error.message : "دانلود همه عکس‌ها انجام نشد.", "error");
  }
}

function approvedForExport(): Story[] {
  const q = ($("search") as HTMLInputElement).value.trim().toLocaleLowerCase("fa");
  return daily().filter((item) => {
    if (item.status !== "approved") {
      return false;
    }
    if (!q) {
      return true;
    }
    return `${item.title} ${item.brand} ${item.id}`.toLocaleLowerCase("fa").includes(q);
  });
}

function xmlText(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
    return map[char] ?? char;
  });
}

function excelColumn(index: number): string {
  return String.fromCharCode(65 + index);
}

function excelStatus(_story: Story): string {
  return "تأیید توسط اپراتور";
}

function approvedWorkbook(stories: Story[]): Blob {
  const encoder = new TextEncoder();
  const header = ["شناسه", "برند", "کپشن", "لینک", "تاریخ", "زمان ارسال", "وضعیت"];
  const rows = [
    header,
    ...stories.map((story) => [
      story.id,
      story.brand,
      story.title || "بدون کپشن",
      story.link || "",
      persianDate(story.day),
      persianDateTime(new Date(story.submittedAt * 1000)),
      excelStatus(story),
    ]),
  ];
  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => {
          const ref = `${excelColumn(columnIndex)}${rowIndex + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  const files = [
    {
      name: "[Content_Types].xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`),
    },
    {
      name: "_rels/.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    },
    {
      name: "xl/workbook.xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="تایید اپراتور" sheetId="1" r:id="rId1"/></sheets>
</workbook>`),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>
  <sheetData>${sheetRows}</sheetData>
</worksheet>`),
    },
  ];
  return new Blob([zipStore(files)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function promptExcel(): void {
  const stories = approvedForExport();
  if (!stories.length) {
    announce("استوری تأییدشده توسط اپراتور برای خروجی اکسل نیست.", "error");
    return;
  }
  const jalali = jalaliFromIso(dayFilter());
  const day = jalali
    ? `${jalali.jy}-${String(jalali.jm).padStart(2, "0")}-${String(jalali.jd).padStart(2, "0")}`
    : dayFilter();
  pendingExcel = {
    blob: approvedWorkbook(stories),
    name: `approved-${day}.xlsx`,
    count: stories.length,
  };
  openDialog(
    "dialog-form",
    `<div class="dialog-head">
      <div>
        <strong>خروجی اکسل</strong>
        <p class="dialog-desc">${fa.format(stories.length)} استوری تأییدشده توسط اپراتور</p>
      </div>
      <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
    </div>
    <div class="download-confirm">
      <p>آیا از گرفتن خروجی اکسل استوری‌های تأییدشده توسط اپراتور مطمئن هستید؟</p>
    </div>
    <footer class="dialog-foot">
      <button type="button" data-close>انصراف</button>
      <button class="primary" type="button" data-confirm-excel>خروجی اکسل</button>
    </footer>`,
  );
}

function downloadExcel(): void {
  if (!pendingExcel) {
    announce("خروجی اکسل انجام نشد.", "error");
    return;
  }
  try {
    saveBlob(pendingExcel.blob, pendingExcel.name);
    const count = pendingExcel.count;
    pendingExcel = null;
    closeDialog();
    announce(`خروجی اکسل ${fa.format(count)} استوری تأییدشده توسط اپراتور دانلود شد.`, "success");
  } catch (error) {
    announce(error instanceof Error ? error.message : "خروجی اکسل انجام نشد.", "error");
  }
}

async function postDecision(ids: string[], decision: "approved" | "rejected", note: string): Promise<void> {
  const payload = ids.map((id) => ({
    id,
    decision,
    note: decision === "approved" ? "" : note,
    event: uuid(),
  }));
  const response = await fetch("/api/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "ثبت تصمیم تأیید نشد");
  }
}

function promptApprove(ids: string[]): void {
  if (!ids.length) {
    return;
  }
  pendingApprove = ids;
  const title = ids.length === 1 ? "تأیید استوری" : `تأیید ${fa.format(ids.length)} پرونده`;
  const question =
    ids.length === 1 ? "آیا از تأیید این پرونده مطمئن هستید؟" : "آیا از تأیید این پرونده‌ها مطمئن هستید؟";
  openDialog(
    "dialog-form dialog-approve",
    `<div class="status-dialog">
      <span class="status-icon success" aria-hidden="true">✓</span>
      <strong>${title}</strong>
      <p>${question}</p>
      <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
    </div>
    <footer class="dialog-foot">
      <button type="button" data-close>انصراف</button>
      <button class="primary" type="button" data-confirm-approve>تأیید</button>
    </footer>`,
  );
}

function promptReject(ids: string[]): void {
  const first = storyById(ids[0] ?? "");
  const preset = first?.primaryReason || first?.operatorNote || "";
  const title = ids.length === 1 ? "رد استوری" : `رد ${fa.format(ids.length)} پرونده`;
  openDialog(
    "dialog-form dialog-destructive",
    `<form id="reasonForm">
      <div class="status-dialog destructive-head">
        <span class="status-icon danger" aria-hidden="true">!</span>
        <strong>${title}</strong>
        <p>آیا از رد این پرونده مطمئن هستید؟ دلیل رد برای ارسال به گروه لازم است.</p>
        <button class="dialog-x" type="button" data-close aria-label="بستن">×</button>
      </div>
      <div id="reasonBox"><label for="reason">دلیل رد</label><textarea id="reason" required rows="4" maxlength="500">${escapeHtml(preset)}</textarea></div>
      <footer class="dialog-foot"><button type="button" data-close>انصراف</button><button type="submit" class="danger">ثبت رد</button></footer>
    </form>`,
  );
  ($("reason") as HTMLTextAreaElement).focus();
  const form = $("reasonForm") as HTMLFormElement;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const note = ($("reason") as HTMLTextAreaElement).value.trim();
    if (!note) {
      return;
    }
    try {
      await postDecision(ids, "rejected", note);
      announce("رد در صف ارسال ثبت شد");
      selected.clear();
      closeDialog();
      await refresh();
    } catch (error) {
      announce(error instanceof Error ? error.message : "خطا");
    }
  };
}

async function approve(ids: string[]): Promise<void> {
  try {
    await postDecision(ids, "approved", "");
    selected.clear();
    showSuccess("تأیید اپراتور ثبت شد.");
    await refresh();
  } catch (error) {
    announce(error instanceof Error ? error.message : "خطا");
  }
}

async function refresh(): Promise<void> {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) {
      throw new Error("state");
    }
    state = (await response.json()) as State;
    render();
  } catch {
    $("summary").textContent = "اتصال به API برقرار نشد. اگر میز را همین الان بالا آورده‌اید چند ثانیه صبر کنید.";
  }
}

$("tabs").addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("[data-tab]") as HTMLElement | null;
  if (!button?.dataset["tab"]) {
    return;
  }
  tab = button.dataset["tab"] as Tab;
  rulesView = false;
  rulesMenuOpen = false;
  selected.clear();
  openMenu = "";
  render();
});

$("avatarToggle").addEventListener("click", (event) => {
  event.stopPropagation();
  rulesMenuOpen = !rulesMenuOpen;
  calendarOpen = false;
  filterOpen = false;
  render();
});
$("showRules").addEventListener("click", (event) => {
  event.stopPropagation();
  rulesView = true;
  rulesMenuOpen = false;
  openMenu = "";
  render();
});

$("grid").addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const menuButton = target.closest("[data-menu]") as HTMLElement | null;
  if (menuButton?.dataset["menu"]) {
    openMenu = openMenu === menuButton.dataset["menu"] ? "" : menuButton.dataset["menu"];
    render();
    return;
  }
  const select = target.closest("[data-select]") as HTMLInputElement | null;
  if (select?.dataset["select"]) {
    const id = select.dataset["select"];
    if (select.checked) {
      selected.add(id);
    } else {
      selected.delete(id);
    }
    render();
    return;
  }
  const button = target.closest("[data-action]") as HTMLElement | null;
  if (!button) {
    return;
  }
  const id = button.dataset["id"];
  if (!id) {
    return;
  }
  if (button.dataset["action"] === "detail") {
    openMenu = "";
    openDetail(id);
  }
  if (button.dataset["action"] === "download-now") {
    openMenu = "";
    void downloadStory(id);
  }
  if (button.dataset["action"] === "download") {
    promptDownload(id);
  }
  if (button.dataset["action"] === "approved") {
    promptApprove([id]);
  }
  if (button.dataset["action"] === "rejected") {
    promptReject([id]);
  }
});

$("dialog").addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.closest("[data-close]")) {
    pendingZip = null;
    pendingExcel = null;
    pendingApprove = [];
    closeDialog();
  }
  if (target.closest("[data-confirm-approve]")) {
    const ids = pendingApprove;
    pendingApprove = [];
    closeDialog();
    if (ids.length) {
      void approve(ids);
    }
  }
  if (target.closest("[data-confirm-download-all]")) {
    downloadAll();
  }
  if (target.closest("[data-confirm-excel]")) {
    downloadExcel();
  }
  const download = target.closest("[data-confirm-download]") as HTMLElement | null;
  if (download?.dataset["confirmDownload"]) {
    void downloadStory(download.dataset["confirmDownload"]);
  }
  const detailDownload = target.closest("[data-action=download]") as HTMLElement | null;
  if (detailDownload?.dataset["id"]) {
    promptDownload(detailDownload.dataset["id"]);
  }
  const decision = target.closest("[data-decision]") as HTMLElement | null;
  if (decision?.dataset["decision"] && decision.dataset["id"]) {
    if (decision.dataset["decision"] === "approved") {
      promptApprove([decision.dataset["id"]]);
    } else {
      promptReject([decision.dataset["id"]]);
    }
  }
});

$("approve").addEventListener("click", () => {
  promptApprove(reviewableIds());
});
$("reject").addEventListener("click", () => {
  promptReject(reviewableIds());
});
$("search").addEventListener("input", () => render());
$("dayToggle").addEventListener("click", (event) => {
  event.stopPropagation();
  calendarOpen = !calendarOpen;
  if (calendarOpen) {
    const selectedDate = jalaliFromIso(dayFilter());
    calendarView = selectedDate ? { jy: selectedDate.jy, jm: selectedDate.jm } : null;
    filterOpen = false;
  }
  render();
});
$("dayPanel").addEventListener("click", (event) => {
  event.stopPropagation();
  const target = event.target as HTMLElement;
  const monthButton = target.closest("[data-month]") as HTMLElement | null;
  if (monthButton?.dataset["month"] && calendarView) {
    calendarView = shiftJalaliMonth(calendarView.jy, calendarView.jm, Number(monthButton.dataset["month"]));
    renderCalendar();
    return;
  }
  const dayButton = target.closest("[data-iso]") as HTMLElement | null;
  if (dayButton?.dataset["iso"]) {
    setSelectedDay(dayButton.dataset["iso"]);
  }
});
$("filterToggle").addEventListener("click", (event) => {
  event.stopPropagation();
  filterOpen = !filterOpen;
  if (filterOpen) {
    statusDraft = statusFilter;
    calendarOpen = false;
  }
  render();
});
$("statusFilter").addEventListener("change", () => {
  statusDraft = ($("statusFilter") as HTMLSelectElement).value;
});
$("clearFilters").addEventListener("click", () => {
  statusDraft = "all";
  statusFilter = "all";
  render();
});
$("applyFilters").addEventListener("click", () => {
  statusFilter = statusDraft;
  filterOpen = false;
  render();
});
$("downloadAll").addEventListener("click", () => {
  void promptDownloadAll();
});
$("exportExcel").addEventListener("click", () => {
  promptExcel();
});

document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (openMenu && !target.closest(".row-menu")) {
    openMenu = "";
    render();
  }
  if (filterOpen && !target.closest(".filter-wrap")) {
    filterOpen = false;
    render();
  }
  if (calendarOpen && !target.closest(".date-field")) {
    calendarOpen = false;
    render();
  }
  if (rulesMenuOpen && !target.closest(".avatar-wrap")) {
    rulesMenuOpen = false;
    render();
  }
});

function tickClock(): void {
  $("clock").textContent = persianDateTime(new Date());
}

dialogEl().addEventListener("close", () => {
  pendingApprove = [];
  pendingZip = null;
  pendingExcel = null;
});

tickClock();
setInterval(tickClock, 30_000);
void refresh();
setInterval(() => void refresh(), 2500);
