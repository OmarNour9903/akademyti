// لوحة المالك: الباقات (شهر / 6 شهور / سنة) وفوترة كل أكاديمية والفواتير
// فاتورة المدة: الأساسي × عدد الشهور مقدم. فاتورة الزيادة: آخر كل شهر على أعلى عدد طلاب، في حدود السقف.
// الإلغاء قبل نهاية المدة: الشهور اللي استخدمها (والشهر اللي بدأه كامل) بسعر الشهر العادي، والباقي رصيد بيتخصم من الفواتير الجاية.
import { db, fs } from "./firebase.js?v=20261226150136";
import { t } from "./i18n.js?v=20261226150136";
import * as BL from "./billing.js?v=20261226150136";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => `${BL.round2(n).toLocaleString("en-US")} ${t("currency")}`;
const fmtIso = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const num = (v) => (v === "" || v == null ? null : Number(v));
const METHODS = ["cash", "instapay", "vodafone", "transfer"];
const durLabel = (m) => t("dur_" + m);
// القيم المقترحة لباقة جديدة: السعر بيقل مع المدة، وسعر الطالب = الأساسي ÷ 50، والسقف بيتحقق عند 300 طالب
const DEFAULT_DUR = { 1: { on: true, base: 500, perStudent: 10, cap: 3000 }, 6: { on: true, base: 450, perStudent: 9, cap: 2700 }, 12: { on: true, base: 400, perStudent: 8, cap: 2400 } };
const isV2Plan = (p) => !!(p && p.durations);

// ===== الباقات =====
export async function loadPlans() {
  const s = await fs.getDocs(fs.collection(db, "plans")).catch(() => ({ docs: [] }));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
}
const limitTxt = (v) => (v ? v : t("unlimited"));
const planDurations = (p) => (isV2Plan(p) ? BL.DURATIONS.filter((m) => p.durations[m] && p.durations[m].on) : []);

export async function renderPlans(box, panel) {
  const plans = await loadPlans();
  box.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h5 fw-bold mb-0">${t("plans")}</h2>
      <button type="button" class="btn btn-brand btn-wide ms-auto" id="planAdd"><i class="bi bi-plus-lg"></i> ${t("add_plan")}</button></div>
    <p class="small text-muted mb-4">${t("plans_hint2")}</p>
    ${plans.length ? `<div class="row g-3">${plans.map((p, i) => `<div class="col-sm-6 col-xl-4"><article class="card card-soft plan-card h-100 ${p.status === "archived" ? "is-archived" : ""}">
      <div class="d-flex align-items-start gap-2"><h3 class="h6 fw-bold mb-0 flex-grow-1">${esc(p.name)}</h3>
        <span class="badge ${p.status === "archived" ? "text-bg-secondary" : "text-bg-success"}">${t(p.status === "archived" ? "archived_plan" : "active_plan")}</span></div>
      ${isV2Plan(p) ? `<div class="small text-muted">${t("included_students")}: <b>${p.included || 0}</b></div>
        <div class="plan-durs">${planDurations(p).map((m) => { const d = p.durations[m]; return `<div class="plan-dur"><div class="fw-semibold">${durLabel(m)}</div>
          <div><b>${money(d.base)}</b> <span class="text-muted small">/ ${t("per_month")}</span></div>
          <div class="small text-muted">${t("extra_student")} ${money(d.perStudent)} · ${t("cap_short")} ${d.cap ? money(d.cap) : t("unlimited")}</div></div>`; }).join("")}</div>`
        : `<div class="alert alert-warning py-2 small mb-0">${t("legacy_plan")}</div>`}
      <dl class="plan-facts">${[[t("max_students"), limitTxt(p.maxStudents)], [t("max_branches"), limitTxt(p.maxBranches)]].map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("")}</dl>
      <div class="d-flex gap-2 mt-auto"><button class="btn btn-outline-primary flex-fill" data-pedit="${i}"><i class="bi bi-pencil"></i> ${t("edit")}</button>
        <button class="btn btn-outline-secondary flex-fill" data-parch="${i}">${t(p.status === "archived" ? "unarchive" : "archive")}</button></div>
    </article></div>`).join("")}</div>`
      : `<div class="card card-soft p-4 text-muted text-center">${t("no_plans")}</div>`}`;
  const reload = () => renderPlans(box, panel);
  box.querySelector("#planAdd").addEventListener("click", () => planForm(null, panel, reload));
  box.querySelectorAll("[data-pedit]").forEach((b) => b.addEventListener("click", () => planForm(plans[b.dataset.pedit], panel, reload)));
  box.querySelectorAll("[data-parch]").forEach((b) => b.addEventListener("click", async () => {
    const p = plans[b.dataset.parch];
    b.disabled = true;
    await fs.updateDoc(fs.doc(db, "plans", p.id), { status: p.status === "archived" ? "active" : "archived" });
    reload();
  }));
}

function planForm(p, panel, done) {
  const dur = isV2Plan(p) ? p.durations : DEFAULT_DUR;
  const inc = isV2Plan(p) ? p.included : 50;
  panel.open(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-3"><h2 class="h5 fw-bold mb-0">${p ? `${t("edit")} — ${esc(p.name)}` : t("add_plan")}</h2>
      <button type="button" class="btn-close ms-auto" data-close aria-label="${t("close")}"></button></div>
    <form id="planF" class="row g-3" novalidate>
      <div class="col-md-6"><label class="form-label" for="plName">${t("plan_name")} <span class="text-danger">*</span></label><input id="plName" class="form-control" required value="${esc(p ? p.name : "")}"></div>
      <div class="col-md-6"><label class="form-label" for="plInc">${t("included_students")}</label><input id="plInc" type="number" min="0" class="form-control" value="${inc ?? 50}"></div>
      <div class="col-12"><div class="table-responsive"><table class="table table-sm align-middle mb-0 stackable">
        <thead><tr><th>${t("duration")}</th><th>${t("base_monthly")}</th><th>${t("extra_student")}</th><th>${t("monthly_cap")}</th></tr></thead>
        <tbody>${BL.DURATIONS.map((m) => { const d = dur[m] || { on: false }; return `<tr>
          <td data-label="${t("duration")}"><label class="d-flex align-items-center gap-2 mb-0"><input type="checkbox" class="form-check-input" name="on${m}" ${d.on ? "checked" : ""}> ${durLabel(m)}</label></td>
          <td data-label="${t("base_monthly")}"><input type="number" min="0" class="form-control form-control-sm" name="base${m}" value="${d.base ?? ""}"></td>
          <td data-label="${t("extra_student")}"><input type="number" min="0" step="0.5" class="form-control form-control-sm" name="ps${m}" value="${d.perStudent ?? ""}"></td>
          <td data-label="${t("monthly_cap")}"><input type="number" min="0" class="form-control form-control-sm" name="cap${m}" value="${d.cap ?? ""}" placeholder="${t("unlimited")}"></td></tr>`; }).join("")}</tbody></table></div></div>
      <div class="col-6 col-md-3"><label class="form-label" for="plMaxS">${t("max_students")}</label><input id="plMaxS" type="number" min="0" class="form-control" value="${(p && p.maxStudents) || ""}" placeholder="${t("unlimited")}"></div>
      <div class="col-6 col-md-3"><label class="form-label" for="plMaxB">${t("max_branches")}</label><input id="plMaxB" type="number" min="0" class="form-control" value="${(p && p.maxBranches) || ""}" placeholder="${t("unlimited")}"></div>
      <div class="col-12 small text-muted">${t("plan_form_hint2")}</div>
      <div class="col-12 d-flex gap-2 align-items-center"><button type="submit" class="btn btn-brand btn-wide">${t("save")}</button><span class="small" data-msg role="status"></span></div>
    </form></div>`);
  const f = panel.el.querySelector("#planF"), msg = panel.el.querySelector("[data-msg]");
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const durations = {};
    BL.DURATIONS.forEach((m) => { durations[m] = { on: f["on" + m].checked, base: num(f["base" + m].value) || 0, perStudent: num(f["ps" + m].value) || 0, cap: num(f["cap" + m].value) || 0 }; });
    const name = f.plName.value.trim();
    const bad = !name || !BL.DURATIONS.some((m) => durations[m].on) || BL.DURATIONS.some((m) => durations[m].on && (!durations[m].base || (durations[m].cap && durations[m].cap < durations[m].base)));
    if (bad) { msg.className = "small text-danger"; msg.textContent = t("err_plan_form"); return; }
    const data = { name, included: num(f.plInc.value) || 0, durations, maxStudents: num(f.plMaxS.value) || 0, maxBranches: num(f.plMaxB.value) || 0,
      pricePerStudent: fs.deleteField(), minMonthly: fs.deleteField() };
    try {
      if (p) await fs.updateDoc(fs.doc(db, "plans", p.id), { ...data, updatedAt: fs.serverTimestamp() });
      else { delete data.pricePerStudent; delete data.minMonthly; await fs.addDoc(fs.collection(db, "plans"), { ...data, status: "active", createdAt: fs.serverTimestamp() }); }
      panel.close(); done();
    } catch (e) { console.error(e); msg.className = "small text-danger"; msg.textContent = `${t("err_generic")} (${e.code || e.message})`; }
  });
}

// ===== حالة فوترة أكاديمية =====
async function invoicesOf(tid) {
  const s = await fs.getDocs(fs.query(fs.collection(db, "platformInvoices"), fs.where("tenantId", "==", tid))).catch(() => ({ docs: [] }));
  // الأحدث فوق (بتاريخ الإصدار)
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ((b.issuedAt && b.issuedAt.seconds) || 0) - ((a.issuedAt && a.issuedAt.seconds) || 0));
}
const live = (i) => i.status !== "cancelled";

// التجربة المجانية: من الأكاديمية نفسها (plan = trial لحد endDate). trialEnd بيفضل محفوظ بعد ما تتحول لمدفوعة
async function trialOf(tid) {
  const s = await fs.getDoc(fs.doc(db, "tenants", tid)).catch(() => null);
  const x = s && s.exists() ? s.data() : {};
  const endIso = x.endDate && x.endDate.toDate ? BL.isoDay(x.endDate.toDate()) : "";
  const end = x.trialEnd || (x.plan === "trial" ? endIso : "");
  const on = x.plan === "trial";
  const active = on && !!x.endDate && x.endDate.toMillis() > Date.now();
  return { on, active, expired: on && !active, end };
}
// الأكاديمية بقت مدفوعة: نهاية اشتراكها = نهاية آخر مدة (بعدها بتتقفل لوحدها لو متجددتش)
const dayStartTs = (iso) => fs.Timestamp.fromDate(new Date(`${iso}T00:00:00`));
const dayEndTs = (iso) => fs.Timestamp.fromDate(new Date(`${iso}T23:59:59`));
async function syncTenant(tid, billing, extra = {}) {
  const terms = BL.termsWithDates(billing);
  if (!terms.length) return;
  const last = terms[terms.length - 1];
  await fs.updateDoc(fs.doc(db, "tenants", tid), { plan: "paid", endDate: dayEndTs(last.end), ...extra });
}
export async function summary(tid) {
  const billing = await BL.loadBilling(tid);
  const trial = await trialOf(tid);
  const cyc = BL.currentCycle(billing);
  const v2 = BL.isV2(billing);
  const [usage, allUsage, invoices, branches] = await Promise.all([
    BL.loadCycleUsage(tid, cyc.start), v2 ? BL.loadAllCycleUsage(tid) : {}, invoicesOf(tid),
    fs.getDocs(fs.collection(db, "tenants", tid, "branches")).then((s) => s.docs.filter((d) => !d.data().deleted).length).catch(() => 0)
  ]);
  const peak = usage ? usage.peak || 0 : 0, current = usage ? usage.current ?? peak : 0;
  const today = BL.todayIso();
  const soonD = new Date(); soonD.setDate(soonD.getDate() + 14);
  const soon = BL.isoDay(soonD);
  const terms = BL.termsWithDates(billing);
  const term = terms.find((x) => x.start <= today && today <= x.end) || null;
  const last = terms[terms.length - 1] || null;
  // الفواتير المطلوبة: فاتورة مقدمة لكل مدة بدأت، وفاتورة زيادة لكل شهر خلص وفيه طلاب فوق المشمولين
  const due = [];
  terms.forEach((tm) => {
    // فاتورة المدة مقدم: تتصدر من أول ما المدة تبدأ، أو قبلها بأسبوعين (التجديد)
    if (tm.start <= soon && !tm.cancelledAt && !invoices.some((i) => live(i) && i.type === "term" && i.termStart === tm.start)) due.push({ kind: "term", term: tm, amount: BL.round2(tm.base * tm.months) });
    tm.cycles.filter((c) => c.end < today).forEach((c) => {
      const u = allUsage[c.start];
      const a = BL.monthAmount(tm, u ? u.peak || 0 : 0);
      if (a.overage > 0 && !invoices.some((i) => live(i) && i.type === "overage" && i.cycleStart === c.start)) due.push({ kind: "overage", term: tm, cycle: c, usage: u, amount: a.overage, calc: a });
    });
  });
  // وقت التجربة مفيش فواتير خالص، وبعدها أي مدة أو شهر بدأ جوه التجربة مبيتحسبش
  const dueNow = trial.on ? [] : due.filter((d) => !trial.end || (d.kind === "term" ? d.term.start : d.cycle.start) > trial.end);
  due.length = 0; due.push(...dueNow);
  const ref = term || last;
  const amount = ref && !trial.on ? BL.monthAmount(ref, peak) : null;
  const snap = ref || null;
  return { trial, billing, v2, legacy: !!billing && !v2, cyc, usage, peak, current, invoices, due, branches, terms, term, last, amount,
    credit: (billing && billing.credit) || 0,
    termEnded: !!(v2 && last && last.end < today), termEnding: !!(term && !term.cancelledAt && term === last && daysBetween(today, term.end) <= 7),
    unpaid: invoices.filter((i) => i.status === "unpaid").length,
    overStudents: !!(snap && billing.maxStudents && current > billing.maxStudents), overBranches: !!(snap && billing.maxBranches && branches > billing.maxBranches) };
}
const addDay = (iso) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + 1); return BL.isoDay(d); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);

export function summaryCell(s) {
  if (!s) return "…";
  if (s.trial && s.trial.on) return `<div class="fw-semibold">${t(s.trial.active ? "trial_until" : "trial_ended_on").replace("{d}", fmtIso(s.trial.end))}</div>
    <div class="ac-nums"><span>${t("peak_short")} <b>${s.peak}</b></span><span>${t("now_short")} <b>${s.current}</b></span></div>
    <div class="small text-muted">${t(s.trial.active ? "billing_paused_trial" : "trial_ended_locked")}</div>`;
  if (s.legacy) return `<div class="text-warning-emphasis small">${t("billing_legacy")}</div>`;
  if (!s.v2) return `<div class="text-muted">${t("billing_free")}</div><div class="ac-nums"><span>${t("peak_short")} <b>${s.peak}</b></span><span>${t("now_short")} <b>${s.current}</b></span></div>`;
  const tm = s.term || s.last;
  return `<div class="fw-semibold">${esc(s.billing.planName || t("custom_pricing"))} · ${durLabel(tm.months === tm.origMonths || !tm.origMonths ? tm.months : tm.origMonths)}</div>
    <div class="small text-muted" dir="ltr">${fmtIso(tm.start)} → ${fmtIso(tm.end)}</div>
    <div class="ac-nums"><span>${t("peak_short")} <b>${s.peak}</b></span><span>${t("now_short")} <b>${s.current}</b></span>${s.amount ? `<span>${t("this_month")} <b>${money(s.amount.total)}</b></span>` : ""}</div>
    ${s.credit ? `<div class="small text-success">${t("credit_balance")}: ${money(s.credit)}</div>` : ""}`;
}
export function summaryFlags(s) {
  if (!s) return "";
  return [s.overStudents || s.overBranches ? `<span class="badge text-bg-warning"><i class="bi bi-exclamation-triangle"></i> ${t("over_limit")}</span>` : "",
    s.unpaid ? `<span class="badge text-bg-danger"><i class="bi bi-receipt"></i> ${t("unpaid_invoices").replace("{n}", s.unpaid)}</span>` : "",
    s.due.length ? `<span class="badge text-bg-info"><i class="bi bi-hourglass-bottom"></i> ${t("invoice_due")}</span>` : "",
    s.trial && s.trial.on ? (s.trial.expired ? `<span class="badge text-bg-dark"><i class="bi bi-lock"></i> ${t("trial_ended_short")}</span>` : "") : s.termEnded ? `<span class="badge text-bg-dark"><i class="bi bi-arrow-repeat"></i> ${t("term_ended")}</span>` : s.termEnding ? `<span class="badge text-bg-warning"><i class="bi bi-calendar-event"></i> ${t("term_ending")}</span>` : "",
    s.legacy ? `<span class="badge text-bg-warning">${t("billing_legacy_short")}</span>` : ""].join("");
}

// العد اليومي من جهاز المالك (الرقم ده اللي تقدر تثق فيه)
export async function recordAll(tenants, onEach) {
  for (const x of tenants.filter((y) => y.status === "active")) {
    try { await BL.recordUsage(x.id, { by: "owner" }); } catch (e) { console.error("usage", x.name, e); }
    if (onEach) onEach(x);
  }
}

// ===== صفحة فوترة أكاديمية =====
function priceFields(prefix, v) {
  return `<div class="col-6 col-md-3"><label class="form-label small" for="${prefix}Base">${t("base_monthly")}</label><input id="${prefix}Base" type="number" min="0" class="form-control" value="${v.base ?? ""}"></div>
    <div class="col-6 col-md-3"><label class="form-label small" for="${prefix}Ps">${t("extra_student")}</label><input id="${prefix}Ps" type="number" min="0" step="0.5" class="form-control" value="${v.perStudent ?? ""}"></div>
    <div class="col-6 col-md-3"><label class="form-label small" for="${prefix}Cap">${t("monthly_cap")}</label><input id="${prefix}Cap" type="number" min="0" class="form-control" value="${v.cap ?? ""}" placeholder="${t("unlimited")}"></div>
    <div class="col-6 col-md-3"><label class="form-label small" for="${prefix}Inc">${t("included_students")}</label><input id="${prefix}Inc" type="number" min="0" class="form-control" value="${v.included ?? ""}"></div>`;
}
const readPrices = (el, prefix) => ({ base: num(el.querySelector(`#${prefix}Base`).value) || 0, perStudent: num(el.querySelector(`#${prefix}Ps`).value) || 0,
  cap: num(el.querySelector(`#${prefix}Cap`).value) || 0, included: num(el.querySelector(`#${prefix}Inc`).value) || 0 });
// سعر الشهر العادي في الباقة (للحساب لو الأكاديمية لغت قبل نهاية المدة)
const monthlyRefOf = (p, fallback) => (isV2Plan(p) && p.durations[1] && p.durations[1].base) || fallback;

export async function openBilling(x, panel, onChange) {
  panel.open(`<div class="card card-soft p-4"><div class="spinner-border spinner-border-sm"></div></div>`);
  const [s, plans] = await Promise.all([summary(x.id), loadPlans()]);
  const b = s.billing || {}, today = BL.todayIso();
  const v2Plans = plans.filter((p) => isV2Plan(p) && (p.status !== "archived" || p.id === b.planId));
  const tm = s.term || s.last;
  const canRenew = !s.trial.on && s.v2 && s.last && (s.termEnded || s.termEnding || s.last.cancelledAt);
  const canCancel = !s.trial.on && s.v2 && s.term && !s.term.cancelledAt;
  const planOpts = (sel) => `<option value="">${t("choose_plan")}</option>${v2Plans.map((p) => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("")}`;
  const durOpts = (p, sel) => (p ? planDurations(p) : BL.DURATIONS).map((m) => `<option value="${m}" ${String(m) === String(sel) ? "selected" : ""}>${durLabel(m)}</option>`).join("");
  const curPlan = plans.find((p) => p.id === b.planId);
  panel.open(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-3"><h2 class="h5 fw-bold mb-0"><i class="bi bi-receipt text-brand"></i> ${t("billing")}: ${esc(x.name)}</h2>
      <button type="button" class="btn-close ms-auto" data-close aria-label="${t("close")}"></button></div>

    <div class="row g-3 mb-3">
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("current_term")}</span><span class="st-value fs-6">${tm ? `${durLabel(tm.origMonths || tm.months)}<span class="d-block small text-muted fw-normal" dir="ltr">${fmtIso(tm.start)} → ${fmtIso(tm.end)}</span>` : "—"}</span></div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("current_cycle")}</span><span class="st-value fs-6" dir="ltr">${fmtIso(s.cyc.start)} → ${fmtIso(s.cyc.end)}</span></div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("cycle_peak")} / ${t("now_short")}</span><span class="st-value">${s.peak} <small class="text-muted fs-6">/ ${s.current}</small></span>${s.usage && s.usage.peakDate ? `<span class="small text-muted" dir="ltr">${fmtIso(s.usage.peakDate)}</span>` : ""}</div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("this_month_total")}</span><span class="st-value">${s.amount ? money(s.amount.total) : "—"}</span>
        ${s.amount ? `<span class="small text-muted">${s.amount.over ? `${t("extra_short")} ${s.amount.over} × ${money(tm.perStudent)}${s.amount.capped ? ` · ${t("cap_reached")}` : ""}` : t("no_extra")}</span>` : ""}</div></div>
    </div>
    ${s.credit ? `<div class="alert alert-success py-2 small">${t("credit_note").replace("{n}", money(s.credit))}</div>` : ""}
    ${s.trial.on ? `<div class="alert alert-info py-2 small">${t(s.trial.active ? "trial_billing_note2" : "trial_ended_note").replace("{d}", fmtIso(s.trial.end))}</div>` : ""}
    ${s.usage && (s.usage.peakCodes || []).length ? `<details class="small mb-3"><summary>${t("peak_codes")} (${s.usage.peakCodes.length})</summary><div class="peak-codes mt-2">${s.usage.peakCodes.map((c) => `<bdi class="code-chip">${esc(c)}</bdi>`).join(" ")}</div></details>` : ""}

    <div id="blDue">${s.due.length ? `<h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("invoices_due")}</h3>
      <div class="d-grid gap-2 mb-3">${s.due.map((d, i) => `<div class="due-row"><div class="flex-grow-1">
        <div class="fw-semibold">${d.kind === "term" ? `${t("inv_term")} — ${durLabel(d.term.months)}` : t("inv_overage")}</div>
        <div class="small text-muted">${d.kind === "term" ? `<span dir="ltr">${fmtIso(d.term.start)} → ${fmtIso(d.term.end)}</span> · ${d.term.months} × ${money(d.term.base)}`
          : `<span dir="ltr">${fmtIso(d.cycle.start)} → ${fmtIso(d.cycle.end)}</span> · ${t("cycle_peak")} ${d.usage ? d.usage.peak : 0} · ${d.calc.over} × ${money(d.term.perStudent)}${d.calc.capped ? ` (${t("cap_reached")})` : ""}`}</div></div>
        <b class="text-nowrap">${money(d.amount)}</b><button type="button" class="btn btn-sm btn-brand btn-wide" data-issue="${i}">${t("issue_invoice")}</button></div>`).join("")}</div>` : ""}</div>

    ${!s.v2 || s.trial.on ? `<h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("start_billing")}</h3>
      ${s.trial.on ? `<p class="small text-muted mb-2">${t("start_billing_from_trial")}</p>` : s.legacy ? `<div class="alert alert-warning py-2 small">${t("billing_legacy_hint")}</div>` : `<p class="small text-muted mb-2">${t("billing_free_hint")}</p>`}
      <form id="startF" class="row g-3 mb-3" novalidate>
        <div class="col-md-5"><label class="form-label small" for="stPlan">${t("plan")}</label><select id="stPlan" class="form-select">${planOpts(b.planId)}</select></div>
        <div class="col-6 col-md-3"><label class="form-label small" for="stDur">${t("duration")}</label><select id="stDur" class="form-select">${durOpts(curPlan && isV2Plan(curPlan) ? curPlan : null, 1)}</select></div>
        <div class="col-6 col-md-4"><label class="form-label small" for="stDate">${t("billing_start")}</label><input id="stDate" type="date" class="form-control" value="${s.trial.end && s.trial.end >= today ? addDay(s.trial.end) : today}"></div>
        ${priceFields("st", {})}
        <div class="col-12 small text-muted">${t("billing_snapshot_hint2")}</div>
        <div class="col-12 d-flex flex-wrap gap-2 align-items-center"><button type="submit" class="btn btn-brand btn-wide">${t("start_billing")}</button>
          ${s.billing && !s.invoices.length ? `<button type="button" class="btn btn-outline-secondary btn-wide" id="blFree">${t("make_free")}</button>` : ""}<span class="small" data-msg role="status"></span></div>
      </form>` : ""}

    ${canRenew ? `<h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("renew")}</h3>
      <p class="small text-muted mb-2">${t("renew_hint")}</p>
      <form id="renF" class="row g-3 mb-3" novalidate>
        <div class="col-md-5"><label class="form-label small" for="rnPlan">${t("plan")}</label><select id="rnPlan" class="form-select">${planOpts(b.planId)}</select></div>
        <div class="col-6 col-md-3"><label class="form-label small" for="rnDur">${t("duration")}</label><select id="rnDur" class="form-select">${durOpts(curPlan && isV2Plan(curPlan) ? curPlan : null, (s.last && (s.last.origMonths || s.last.months)) || 1)}</select></div>
        ${priceFields("rn", {})}
        <div class="col-12 d-flex gap-2 align-items-center"><button type="submit" class="btn btn-brand btn-wide"><i class="bi bi-arrow-repeat"></i> ${t("renew")}</button><span class="small" data-msg2 role="status"></span></div>
      </form>` : ""}

    ${s.v2 && !s.trial.on ? `<div class="d-flex flex-wrap gap-2 align-items-end mb-3 pt-3 border-top">
      <form id="extF" class="d-flex flex-wrap gap-2 align-items-end"><div><label class="form-label small" for="extEnd">${t("extend_cycle")}</label><input id="extEnd" type="date" class="form-control form-control-sm" value="${s.cyc.end}" min="${s.cyc.start}"></div>
        <button type="submit" class="btn btn-sm btn-outline-primary btn-wide">${t("save")}</button></form>
      ${canCancel ? `<button type="button" class="btn btn-sm btn-outline-danger btn-wide ms-auto" id="cancelTerm"><i class="bi bi-x-circle"></i> ${t("cancel_term")}</button>` : ""}
    </div><div id="cancelBox"></div>` : ""}

    <h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("invoices")}</h3>
    <div id="invList">${invoiceTable(s.invoices, true)}</div>
    <div id="invForm"></div>
  </div>`);
  const el = panel.el;
  const refresh = () => { onChange(); openBilling(x, panel, onChange); };
  const say = (sel, text, cls = "") => { const m = el.querySelector(sel); if (m) { m.className = `small ${cls}`; m.textContent = text; } };

  // اختيار الباقة والمدة بيملا الأسعار (ولو عدّلتها تبقى تسعير خاص)
  const wire = (pfx) => {
    const ps = el.querySelector(`#${pfx}Plan`), ds = el.querySelector(`#${pfx}Dur`);
    if (!ps) return;
    const fill = () => {
      const p = plans.find((y) => y.id === ps.value);
      if (p && isV2Plan(p)) {
        const keep = ds.value;
        ds.innerHTML = durOpts(p, keep);
        const d = p.durations[ds.value] || {};
        el.querySelector(`#${pfx}Base`).value = d.base ?? ""; el.querySelector(`#${pfx}Ps`).value = d.perStudent ?? "";
        el.querySelector(`#${pfx}Cap`).value = d.cap || ""; el.querySelector(`#${pfx}Inc`).value = p.included ?? "";
      }
    };
    ps.addEventListener("change", fill); ds.addEventListener("change", fill); fill();
  };
  wire("st"); wire("rn");
  const termFrom = (pfx) => {
    const p = plans.find((y) => y.id === el.querySelector(`#${pfx}Plan`).value);
    const months = Number(el.querySelector(`#${pfx}Dur`).value) || 1;
    const prices = readPrices(el, pfx);
    const d = p && isV2Plan(p) ? p.durations[months] || {} : {};
    const custom = !p || ["base", "perStudent", "cap"].some((k) => Number(d[k] || 0) !== Number(prices[k] || 0)) || Number(p.included || 0) !== Number(prices.included || 0);
    return { p, term: { months, ...prices, monthlyRef: monthlyRefOf(p, prices.base), custom, createdAt: today } };
  };

  el.querySelector("#startF")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const { p, term } = termFrom("st");
    if (!term.base) { say("[data-msg]", t("err_plan_form"), "text-danger"); return; }
    const start = el.querySelector("#stDate").value || today;
    try {
      const nb = { planId: p ? p.id : "", planName: p ? p.name : t("custom_pricing"), activatedAt: start, overrides: {}, credit: s.credit || 0,
        maxStudents: p ? p.maxStudents || 0 : 0, maxBranches: p ? p.maxBranches || 0 : 0, terms: [term], status: "active" };
      await fs.setDoc(BL.billingRef(x.id), { ...nb, updatedAt: fs.serverTimestamp() });
      const nt = BL.termsWithDates(nb)[0];
      await syncTenant(x.id, nb, { startDate: dayStartTs(start), planHistory: fs.arrayUnion({ plan: "paid", start, end: nt.end, note: `${nb.planName} · ${durLabel(term.months)}`, at: today }) });
      await BL.recordUsage(x.id, { by: "owner" }).catch((e) => console.error(e));
      refresh();
    } catch (e) { console.error(e); say("[data-msg]", `${t("err_generic")} (${e.code || e.message})`, "text-danger"); }
  });
  el.querySelector("#blFree")?.addEventListener("click", async () => { await fs.deleteDoc(BL.billingRef(x.id)); refresh(); });

  // التجديد بسعر الباقة وقت التجديد. لو فات وقت من غير اشتراك، المدة الجديدة بتبدأ من الدورة الحالية
  el.querySelector("#renF")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const { p, term } = termFrom("rn");
    if (!term.base) { say("[data-msg2]", t("err_plan_form"), "text-danger"); return; }
    const nextIdx = s.last.startIdx + s.last.months;
    const gap = Math.max(0, BL.cycleIndex(b, today) - nextIdx);
    try {
      const upd = { terms: [...b.terms, { ...term, gap }], planId: p ? p.id : b.planId, planName: p ? p.name : b.planName,
        maxStudents: p ? p.maxStudents || 0 : b.maxStudents || 0, maxBranches: p ? p.maxBranches || 0 : b.maxBranches || 0, status: "active" };
      await fs.updateDoc(BL.billingRef(x.id), { ...upd, updatedAt: fs.serverTimestamp() });
      const nbill = { ...b, ...upd }, terms = BL.termsWithDates(nbill), nt = terms[terms.length - 1];
      await syncTenant(x.id, nbill, { planHistory: fs.arrayUnion({ plan: "paid", start: nt.start, end: nt.end, note: `${t("renew")} · ${durLabel(term.months)}`, at: today }) });
      refresh();
    } catch (e) { console.error(e); say("[data-msg2]", `${t("err_generic")} (${e.code || e.message})`, "text-danger"); }
  });

  el.querySelector("#extF")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const end = ev.target.extEnd.value;
    if (!end || end < s.cyc.start) return;
    await fs.updateDoc(BL.billingRef(x.id), { [`overrides.${s.cyc.start}`]: end });
    await syncTenant(x.id, { ...b, overrides: { ...(b.overrides || {}), [s.cyc.start]: end } });
    refresh();
  });

  el.querySelectorAll("[data-issue]").forEach((btn) => btn.addEventListener("click", async () => {
    btn.disabled = true;
    try { await issueInvoice(x, s.due[btn.dataset.issue]); refresh(); }
    catch (e) { console.error(e); btn.disabled = false; alertIn(el, `${t("err_generic")} (${e.code || e.message})`); }
  }));
  el.querySelector("#cancelTerm")?.addEventListener("click", () => cancelPreview(x, s, el.querySelector("#cancelBox"), refresh));
  el.querySelectorAll("[data-pay]").forEach((btn) => btn.addEventListener("click", () => payForm(s.invoices.find((i) => i.id === btn.dataset.pay), el.querySelector("#invForm"), refresh)));
  el.querySelectorAll("[data-icancel]").forEach((btn) => btn.addEventListener("click", () => cancelForm(s.invoices.find((i) => i.id === btn.dataset.icancel), el.querySelector("#invForm"), refresh)));
}
const alertIn = (el, text) => { const d = el.querySelector("#blDue"); if (d) d.insertAdjacentHTML("afterbegin", `<div class="alert alert-danger py-2 small">${esc(text)}</div>`); };

// ===== إصدار الفواتير (الرصيد بيتخصم لوحده) =====
async function writeInvoice(x, data) {
  // رقم الفاتورة بسنة الإصدار
  const year = BL.todayIso().slice(0, 4);
  const cRef = fs.doc(db, "platform", "counters"), iRef = fs.doc(fs.collection(db, "platformInvoices")), bRef = BL.billingRef(x.id);
  await fs.runTransaction(db, async (tx) => {
    const [c, bs] = await Promise.all([tx.get(cRef), tx.get(bRef)]);
    const n = ((c.exists() && c.data()["inv" + year]) || 0) + 1;
    const credit = (bs.exists() && bs.data().credit) || 0;
    const creditUsed = BL.round2(Math.min(credit, data.totalBefore));
    const total = BL.round2(data.totalBefore - creditUsed);
    tx.set(cRef, { ["inv" + year]: n }, { merge: true });
    if (creditUsed > 0) tx.update(bRef, { credit: BL.round2(credit - creditUsed) });
    tx.set(iRef, { ...data, no: `INV-${year}-${String(n).padStart(4, "0")}`, tenantId: x.id, tenantName: x.name, creditUsed, total,
      status: total === 0 ? "paid" : "unpaid", ...(total === 0 ? { payment: { date: BL.todayIso(), method: "credit", ref: "", note: "", at: fs.serverTimestamp() } } : {}),
      issuedAt: fs.serverTimestamp() });
  });
}
function issueInvoice(x, d) {
  const tm = d.term;
  const prices = { base: tm.base, perStudent: tm.perStudent, cap: tm.cap || 0, included: tm.included || 0, months: tm.months };
  if (d.kind === "term") return writeInvoice(x, { type: "term", termStart: tm.start, termEnd: tm.end, cycleStart: tm.start, cycleEnd: tm.end, periodEnd: tm.end, ...prices, totalBefore: d.amount });
  return writeInvoice(x, { type: "overage", termStart: tm.start, cycleStart: d.cycle.start, cycleEnd: d.cycle.end, periodEnd: d.cycle.end, ...prices,
    peak: d.usage ? d.usage.peak || 0 : 0, peakDate: d.usage ? d.usage.peakDate || "" : "", peakCodes: d.usage ? d.usage.peakCodes || [] : [],
    over: d.calc.over, capped: d.calc.capped, totalBefore: d.amount });
}

// ===== الإلغاء قبل نهاية المدة =====
// الشهور المستخدمة (والشهر الحالي كامل) × سعر الشهر العادي. لو كان دافع: الباقي رصيد (ميقلش عن صفر). لو مدفعش: فاتورة بالمستخدم بس
function cancelPreview(x, s, box, done) {
  const tm = s.term, today = BL.todayIso();
  const used = tm.cycles.filter((c) => c.start <= today).length;
  const ref = tm.monthlyRef || tm.base;
  const charge = BL.round2(used * ref);
  const inv = s.invoices.find((i) => live(i) && i.type === "term" && i.termStart === tm.start);
  const paid = inv && inv.status === "paid" ? BL.round2(inv.totalBefore ?? inv.total) : 0;
  const credit = inv && inv.status === "paid" ? Math.max(0, BL.round2(paid - charge)) : 0;
  const owe = inv && inv.status === "paid" ? 0 : charge;
  const lastUsed = tm.cycles[used - 1];
  box.innerHTML = `<div class="card p-3 mb-3 wipe-card">
    <h4 class="h6 fw-bold text-danger mb-2">${t("cancel_term")}</h4>
    <dl class="plan-facts mb-2">
      <div><dt>${t("months_used")}</dt><dd>${used} / ${tm.months}</dd></div>
      <div><dt>${t("charge_used")}</dt><dd>${used} × ${money(ref)} = ${money(charge)}</dd></div>
      <div><dt>${t("paid_for_term")}</dt><dd>${inv ? (inv.status === "paid" ? money(paid) : `${t("inv_unpaid")} (${money(inv.total)})`) : t("no_invoice_yet")}</dd></div>
      <div><dt>${owe ? t("will_invoice") : t("credit_added")}</dt><dd class="fw-bold">${money(owe || credit)}</dd></div>
      <div><dt>${t("access_until")}</dt><dd dir="ltr">${fmtIso(lastUsed.end)}</dd></div>
    </dl>
    <p class="small text-muted mb-2">${t("cancel_term_hint")}</p>
    <div class="d-flex gap-2"><button type="button" class="btn btn-danger btn-wide" id="cnGo">${t("confirm_cancel_term")}</button><button type="button" class="btn btn-light btn-wide" id="cnX">${t("cancel")}</button></div></div>`;
  box.querySelector("#cnX").addEventListener("click", () => { box.innerHTML = ""; });
  box.querySelector("#cnGo").addEventListener("click", async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      const b = s.billing;
      const terms = b.terms.map((y, i) => (i === tm.index ? { ...y, origMonths: y.months, months: used, cancelledAt: today, charge, creditAdded: credit } : y));
      if (inv && inv.status === "unpaid") await fs.updateDoc(fs.doc(db, "platformInvoices", inv.id), { status: "cancelled", cancelReason: t("cancel_term_reason"), cancelledAt: fs.serverTimestamp() });
      await fs.updateDoc(BL.billingRef(x.id), { terms, credit: BL.round2((b.credit || 0) + credit), status: "cancelled", updatedAt: fs.serverTimestamp() });
      // الاشتراك بيفضل شغال لحد آخر شهر اتحسب، وبعدها الأكاديمية بتتقفل
      await syncTenant(x.id, { ...b, terms });
      if (owe > 0) await writeInvoice(x, { type: "cancel", termStart: tm.start, cycleStart: tm.start, cycleEnd: lastUsed.end, periodEnd: lastUsed.end,
        months: used, base: ref, perStudent: tm.perStudent, cap: tm.cap || 0, included: tm.included || 0, totalBefore: owe });
      done();
    } catch (e) { console.error(e); box.insertAdjacentHTML("beforeend", `<div class="alert alert-danger py-2 small mt-2">${esc(`${t("err_generic")} (${e.code || e.message})`)}</div>`); }
  });
}

// ===== جدول الفواتير (للمالك والمدير) =====
function invDetail(i) {
  if (i.type === "term") return `${durLabel(i.months)}: ${i.months} × ${money(i.base)}`;
  if (i.type === "overage") return `${t("cycle_peak")} ${i.peak} · ${i.over} × ${money(i.perStudent)}${i.capped ? ` (${t("cap_reached")})` : ""}`;
  if (i.type === "cancel") return `${t("months_used")}: ${i.months} × ${money(i.base)}`;
  return i.usedMin ? t("min_applied") : `${i.peak} × ${money(i.pricePerStudent)}`;
}
export function invoiceTable(list, owner = false) {
  if (!list.length) return `<p class="text-muted small mb-0">${t("no_invoices")}</p>`;
  return `<div class="table-responsive"><table class="table table-sm align-middle mb-0 stackable">
    <thead><tr><th>${t("invoice_no")}</th><th>${t("type")}</th><th>${t("period")}</th><th>${t("details")}</th><th>${t("total")}</th><th>${t("status")}</th>${owner ? "<th></th>" : ""}</tr></thead>
    <tbody>${list.map((i) => `<tr><td class="font-monospace small" data-label="${t("invoice_no")}">${esc(i.no)}</td>
      <td data-label="${t("type")}">${t("inv_type_" + (i.type || "legacy"))}</td>
      <td class="small" dir="ltr" data-label="${t("period")}">${fmtIso(i.cycleStart)} → ${fmtIso(i.cycleEnd)}</td>
      <td class="small" data-label="${t("details")}">${invDetail(i)}${i.creditUsed ? `<div class="text-success">${t("credit_used")}: ${money(i.creditUsed)}</div>` : ""}</td>
      <td class="fw-semibold" data-label="${t("total")}">${money(i.total)}</td>
      <td data-label="${t("status")}"><span class="badge ${i.status === "paid" ? "text-bg-success" : i.status === "cancelled" ? "text-bg-secondary" : "text-bg-danger"}">${t("inv_" + i.status)}</span>
        ${i.status === "paid" && i.payment ? `<div class="small text-muted">${fmtIso(i.payment.date)} · ${t("pm_" + i.payment.method)}${i.payment.ref ? ` · ${esc(i.payment.ref)}` : ""}</div>` : ""}
        ${i.status === "cancelled" ? `<div class="small text-muted">${esc(i.cancelReason || "")}</div>` : ""}</td>
      ${owner ? `<td class="text-end" data-label="">${i.status === "unpaid" ? `<button class="btn btn-sm btn-success btn-wide" data-pay="${i.id}">${t("record_payment")}</button>
        <button class="btn btn-sm btn-outline-secondary" data-icancel="${i.id}">${t("cancel_invoice")}</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}

function payForm(inv, box, done) {
  box.innerHTML = `<form class="card p-3 mt-3" id="payF"><h4 class="h6 fw-bold">${t("record_payment")} — <span class="font-monospace">${esc(inv.no)}</span> (${money(inv.total)})</h4>
    <div class="row g-2"><div class="col-6 col-md-3"><label class="form-label small" for="pyDate">${t("date")}</label><input id="pyDate" type="date" class="form-control" value="${BL.todayIso()}" required></div>
      <div class="col-6 col-md-3"><label class="form-label small" for="pyM">${t("payment_method")}</label><select id="pyM" class="form-select">${METHODS.map((m) => `<option value="${m}">${t("pm_" + m)}</option>`).join("")}</select></div>
      <div class="col-6 col-md-3"><label class="form-label small" for="pyRef">${t("reference_no")}</label><input id="pyRef" class="form-control"></div>
      <div class="col-6 col-md-3"><label class="form-label small" for="pyNote">${t("notes")}</label><input id="pyNote" class="form-control"></div></div>
    <div class="d-flex gap-2 mt-2"><button class="btn btn-success btn-wide" type="submit">${t("save")}</button><button class="btn btn-light btn-wide" type="button" data-x>${t("cancel")}</button></div></form>`;
  const f = box.querySelector("#payF");
  f.querySelector("[data-x]").addEventListener("click", () => { box.innerHTML = ""; });
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    await fs.updateDoc(fs.doc(db, "platformInvoices", inv.id), { status: "paid",
      payment: { date: f.pyDate.value, method: f.pyM.value, ref: f.pyRef.value.trim(), note: f.pyNote.value.trim(), at: fs.serverTimestamp() } });
    done();
  });
}

function cancelForm(inv, box, done) {
  box.innerHTML = `<form class="card p-3 mt-3" id="cnF"><h4 class="h6 fw-bold">${t("cancel_invoice")} — <span class="font-monospace">${esc(inv.no)}</span></h4>
    <label class="form-label small" for="cnR">${t("cancel_reason")} <span class="text-danger">*</span></label><input id="cnR" class="form-control" required>
    <p class="small text-muted mt-2 mb-2">${t("cancel_invoice_hint")}</p>
    <div class="d-flex gap-2"><button class="btn btn-danger btn-wide" type="submit">${t("cancel_invoice")}</button><button class="btn btn-light btn-wide" type="button" data-x>${t("cancel")}</button></div></form>`;
  const f = box.querySelector("#cnF");
  f.querySelector("[data-x]").addEventListener("click", () => { box.innerHTML = ""; });
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const reason = f.cnR.value.trim();
    if (!reason) return;
    await fs.updateDoc(fs.doc(db, "platformInvoices", inv.id), { status: "cancelled", cancelReason: reason, cancelledAt: fs.serverTimestamp() });
    done();
  });
}
