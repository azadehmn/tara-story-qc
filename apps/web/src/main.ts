import "./styles.css";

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
  status: "queue" | "approved" | "rejected" | "checking";
  qc: QcItem[];
  primaryReason: string | null;
  aiVerdict: string | null;
  operatorNote: string;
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

type Tab = "queue" | "approved" | "rejected" | "reasons";

const fa = new Intl.NumberFormat("fa-IR");
const labels: Record<Tab, string> = {
  queue: "صف امروز",
  approved: "تأییدشده",
  rejected: "ردشده",
  reasons: "دلایل",
};

const $ = (id: string) => document.getElementById(id)!;

let state: State = { status: "در حال بارگذاری…", today: "", items: [], reasons: [] };
let tab: Tab = "queue";
const selected = new Set<string>();
let noticeTimer = 0;

function escapeHtml(value: string): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char] ?? char;
  });
}

function uuid(): string {
  return crypto.randomUUID();
}

function announce(message: string): void {
  $("notice").textContent = message;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    $("notice").textContent = "";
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

function dayFilter(): string {
  return ($("day") as HTMLInputElement).value || state.today;
}

function daily(): Story[] {
  const day = dayFilter();
  return state.items.filter((item) => item.day === day);
}

function filtered(): Story[] {
  if (tab === "reasons") {
    return [];
  }
  const q = ($("search") as HTMLInputElement).value.trim().toLocaleLowerCase("fa");
  return daily().filter((item) => {
    if (item.status !== tab) {
      return false;
    }
    if (!q) {
      return true;
    }
    return `${item.title} ${item.brand}`.toLocaleLowerCase("fa").includes(q);
  });
}

function counts() {
  const items = daily();
  return {
    queue: items.filter((i) => i.status === "queue").length,
    approved: items.filter((i) => i.status === "approved").length,
    rejected: items.filter((i) => i.status === "rejected").length,
    reasons: state.reasons.length,
  };
}

function chip(story: Story): string {
  if (story.currentDecision === "approved") {
    return `<span class="chip approved">${story.status === "approved" ? "تأیید و ارسال‌شده" : "تأیید · در صف ارسال"}</span>`;
  }
  if (story.currentDecision === "rejected") {
    return `<span class="chip rejected">${story.status === "rejected" ? "رد و ارسال‌شده" : "رد · در صف ارسال"}</span>`;
  }
  const ai =
    story.aiVerdict === "approve"
      ? "پیشنهاد تأیید AI"
      : story.aiVerdict === "reject"
        ? "پیشنهاد رد AI"
        : "در صف بررسی";
  return `<span class="chip">${ai}</span>`;
}

function qcBox(story: Story): string {
  const blocking = story.qc.filter((row) => row.severity !== "note");
  if (!blocking.length) {
    return `<div class="qc-reasons ok"><strong>نتیجهٔ بررسی خودکار</strong><ul><li>مشخصات فایل و بررسی بصری تأیید شد.</li></ul></div>`;
  }
  return `<div class="qc-reasons"><strong>نتیجهٔ بررسی خودکار</strong><ul>${blocking
    .map((row) => `<li>${escapeHtml(row.message)}</li>`)
    .join("")}</ul></div>`;
}

function render(): void {
  $("summary").textContent = state.status;
  const n = counts();
  $("stats").innerHTML = [
    ["صف امروز", n.queue],
    ["تأییدشده", n.approved],
    ["ردشده", n.rejected],
    ["قواعد", n.reasons],
  ]
    .map(([label, value]) => `<div class="stat"><span>${label}</span><strong>${fa.format(Number(value))}</strong></div>`)
    .join("");

  $("tabs").innerHTML = (Object.keys(labels) as Tab[])
    .map(
      (key) =>
        `<button data-tab="${key}" aria-pressed="${key === tab}">${labels[key]} <span class="count">${fa.format(n[key])}</span></button>`,
    )
    .join("");

  const dayInput = $("day") as HTMLInputElement;
  if (!dayInput.value && state.today) {
    dayInput.value = state.today;
  }

  const bulk = $("bulk");
  const toolbar = document.querySelector(".toolbar") as HTMLElement;
  bulk.hidden = tab !== "queue";
  toolbar.hidden = tab === "reasons";

  if (tab === "reasons") {
    $("shown").textContent = "قواعد پذیرنده · شمارش موارد ناموفق در آرشیو";
    $("grid").innerHTML = `<table class="reasons-table"><thead><tr><th>قاعده</th><th>نوع</th><th>متن پاسخ</th><th>موارد</th></tr></thead><tbody>${state.reasons
      .map(
        (row) =>
          `<tr><td>${escapeHtml(row.title)}</td><td>${row.kind === "deterministic" ? "قطعی" : row.kind === "visual" ? "بصری" : "سیاست"}</td><td>${escapeHtml(row.message)}</td><td>${fa.format(row.failCount)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
    return;
  }

  const items = filtered();
  $("shown").textContent = `نمایش ${fa.format(items.length)} از ${fa.format(daily().length)} استوری روز ${persianDate(dayFilter())} · ${labels[tab]}`;
  if (!items.length) {
    $("grid").innerHTML = `<p class="empty">موردی در این نما نیست.</p>`;
    syncBulk();
    return;
  }
  $("grid").innerHTML = items
    .map((story) => {
      const canAct = story.canOverride || story.status === "queue";
      return `<article class="card${selected.has(story.id) ? " selected" : ""}">
        <button class="thumb" type="button" data-action="detail" data-id="${escapeHtml(story.id)}">
          <img alt="" src="${escapeHtml(story.imageUrl)}" />
        </button>
        ${canAct ? `<label class="check"><input type="checkbox" data-select="${escapeHtml(story.id)}" ${selected.has(story.id) ? "checked" : ""}></label>` : ""}
        <div class="info"><h3>${escapeHtml(story.brand)}</h3><div class="meta"><span>${escapeHtml(story.title)}</span>${chip(story)}</div></div>
        <p class="image-reference">شناسه · <bdi>${escapeHtml(story.id)}</bdi></p>
        ${qcBox(story)}
        <p class="reply-line">${escapeHtml(story.replyLabel || "هنوز پاسخی ارسال نشده")}</p>
        <div class="card-actions">
          <button data-action="detail" data-id="${escapeHtml(story.id)}">جزئیات</button>
          ${canAct ? `<button data-action="approved" data-id="${escapeHtml(story.id)}">تأیید</button>` : ""}
          ${canAct ? `<button class="danger" data-action="rejected" data-id="${escapeHtml(story.id)}">رد</button>` : ""}
          ${story.canResend ? `<button data-action="resend" data-id="${escapeHtml(story.id)}">ارسال مجدد</button>` : ""}
        </div>
      </article>`;
    })
    .join("");
  syncBulk();
}

function syncBulk(): void {
  const enabled = selected.size > 0 && tab === "queue";
  ($("approve") as HTMLButtonElement).disabled = !enabled;
  ($("reject") as HTMLButtonElement).disabled = !enabled;
}

function storyById(id: string): Story | undefined {
  return state.items.find((item) => item.id === id);
}

function openDetail(id: string): void {
  const story = storyById(id);
  if (!story) {
    return;
  }
  const dialog = $("dialog") as HTMLDialogElement;
  const canAct = story.canOverride || story.status === "queue";
  dialog.innerHTML = `<div class="dialog-head"><strong>${escapeHtml(story.title)}</strong><button data-close>بستن</button></div>
    <div class="detail">
      <div class="thumb"><img alt="" src="${escapeHtml(story.imageUrl)}" /></div>
      <section>
        <h3>${escapeHtml(story.brand)}</h3>
        <p>${chip(story)}</p>
        <p>${escapeHtml(persianDate(story.day))}</p>
        <p>${story.link ? `<a href="${escapeHtml(story.link)}" rel="noopener noreferrer" target="_blank">باز کردن لینک مقصد</a>` : "لینک مقصد ثبت نشده"}</p>
        <h3>نتیجهٔ QC</h3>
        ${story.qc.length ? `<ul>${story.qc.map((row) => `<li>${escapeHtml(row.message)}</li>`).join("")}</ul>` : "<p>نتیجهٔ QC ثبت نشده.</p>"}
        <p>${escapeHtml(story.replyLabel || "")}</p>
      </section>
    </div>
    <footer class="dialog-foot">
      ${canAct ? `<button data-decision="rejected" class="danger" data-id="${escapeHtml(story.id)}">رد</button><button data-decision="approved" class="primary" data-id="${escapeHtml(story.id)}">تأیید</button>` : ""}
      ${story.canResend ? `<button data-action="resend" data-id="${escapeHtml(story.id)}">ارسال مجدد</button>` : ""}
    </footer>`;
  dialog.showModal();
}

function closeDialog(): void {
  const dialog = $("dialog") as HTMLDialogElement;
  dialog.close();
  dialog.innerHTML = "";
}

async function postDecision(ids: string[], decision: "approved" | "rejected", note: string, resend = false): Promise<void> {
  const payload = ids.map((id) => ({
    id,
    decision,
    note: decision === "approved" ? "" : note,
    event: uuid(),
  }));
  const url = resend ? "/api/reply/resend" : "/api/reply";
  const body = resend ? payload[0] : payload;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "ثبت تصمیم تأیید نشد");
  }
}

function promptReject(ids: string[], resend = false): void {
  const dialog = $("dialog") as HTMLDialogElement;
  const first = storyById(ids[0] ?? "");
  const preset = first?.primaryReason || first?.operatorNote || "";
  dialog.innerHTML = `<form id="reasonForm"><div class="dialog-head"><strong>رد ${fa.format(ids.length)} پرونده</strong><button type="button" data-close>بستن</button></div>
    <div id="reasonBox"><label for="reason">دلیل رد</label><textarea id="reason" required rows="3" maxlength="500">${escapeHtml(preset)}</textarea></div>
    <footer class="dialog-foot"><button type="submit" class="danger">ثبت رد</button></footer></form>`;
  dialog.showModal();
  const form = $("reasonForm") as HTMLFormElement;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const note = ($("reason") as HTMLTextAreaElement).value.trim();
    if (!note) {
      return;
    }
    try {
      await postDecision(ids, "rejected", note, resend);
      announce("رد در صف ارسال ثبت شد");
      selected.clear();
      closeDialog();
      await refresh();
    } catch (error) {
      announce(error instanceof Error ? error.message : "خطا");
    }
  };
}

async function approve(ids: string[], resend = false): Promise<void> {
  try {
    await postDecision(ids, "approved", "", resend);
    announce("تأیید در صف ارسال ثبت شد");
    selected.clear();
    closeDialog();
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
  selected.clear();
  render();
});

$("grid").addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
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
    openDetail(id);
  }
  if (button.dataset["action"] === "approved") {
    void approve([id]);
  }
  if (button.dataset["action"] === "rejected") {
    promptReject([id]);
  }
  if (button.dataset["action"] === "resend") {
    const story = storyById(id);
    if (story?.currentDecision === "approved") {
      void approve([id], true);
    } else {
      promptReject([id], true);
    }
  }
});

$("dialog").addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.dataset["close"] !== undefined || target.getAttribute("data-close") !== null) {
    if (target.closest("[data-close]") || target.hasAttribute("data-close")) {
      closeDialog();
    }
  }
  const decision = target.closest("[data-decision]") as HTMLElement | null;
  if (decision?.dataset["decision"] && decision.dataset["id"]) {
    if (decision.dataset["decision"] === "approved") {
      void approve([decision.dataset["id"]]);
    } else {
      promptReject([decision.dataset["id"]]);
    }
  }
  const resend = target.closest("[data-action=resend]") as HTMLElement | null;
  if (resend?.dataset["id"]) {
    const story = storyById(resend.dataset["id"]);
    if (story?.currentDecision === "approved") {
      void approve([resend.dataset["id"]], true);
    } else {
      promptReject([resend.dataset["id"]], true);
    }
  }
});

$("approve").addEventListener("click", () => {
  void approve([...selected]);
});
$("reject").addEventListener("click", () => {
  promptReject([...selected]);
});
$("search").addEventListener("input", () => render());
$("day").addEventListener("change", () => {
  selected.clear();
  render();
});

function tickClock(): void {
  $("clock").textContent = new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date());
}

tickClock();
setInterval(tickClock, 30_000);
void refresh();
setInterval(() => void refresh(), 2500);
