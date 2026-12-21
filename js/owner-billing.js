// لوحة المالك: الباقات وفوترة كل أكاديمية والفواتير
import { db, fs } from "./firebase.js?v=20261221182630";
import { t } from "./i18n.js?v=20261221182630";
import * as BL from "./billing.js?v=20261221182630";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => `${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-US")} ${t("currency")}`;
const fmtIso = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const num = (v) => (v === "" || v == null ? null : Number(v));
const LIMIT_KEYS = ["pricePerStudent", "minMonthly", "maxStudents", "maxBranches"];
const METHODS = ["cash", "instapay", "vodafone", "transfer"];

// ===== الباقات =====
export async function loadPlans() {
  const s = await fs.getDocs(fs.collection(db, "plans")).catch(() => ({ docs: [] }));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
}
const limitTxt = (v) => (v ? v : t("unlimited"));

export async function renderPlans(box, panel) {
  const plans = await loadPlans();
  const row = (label, v) => `<div><dt>${label}</dt><dd>${v}</dd></div>`;
  box.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h5 fw-bold mb-0">${t("plans")}</h2>
      <button type="button" class="btn btn-brand btn-wide ms-auto" id="planAdd"><i class="bi bi-plus-lg"></i> ${t("add_plan")}</button></div>
    <p class="small text-muted mb-4">${t("plans_hint")}</p>
    ${plans.length ? `<div class="row g-3">${plans.map((p, i) => `<div class="col-sm-6 col-xl-4"><article class="card card-soft plan-card h-100 ${p.status === "archived" ? "is-archived" : ""}">
      <div class="d-flex align-items-start gap-2"><h3 class="h6 fw-bold mb-0 flex-grow-1">${esc(p.name)}</h3>
        <span class="badge ${p.status === "archived" ? "text-bg-secondary" : "text-bg-success"}">${t(p.status === "archived" ? "archived_plan" : "active_plan")}</span></div>
      <div class="plan-price"><b>${money(p.pricePerStudent)}</b> <span>/ ${t("per_student")}</span></div>
      <dl class="plan-facts">${row(t("min_monthly"), money(p.minMonthly))}${row(t("max_students"), limitTxt(p.maxStudents))}${row(t("max_branches"), limitTxt(p.maxBranches))}</dl>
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
  const v = (k) => (p && p[k] != null ? p[k] : "");
  panel.open(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-3"><h2 class="h5 fw-bold mb-0">${p ? `${t("edit")} — ${esc(p.name)}` : t("add_plan")}</h2>
      <button type="button" class="btn-close ms-auto" data-close aria-label="${t("close")}"></button></div>
    <form id="planF" class="row g-3" novalidate>
      <div class="col-md-4"><label class="form-label" for="plName">${t("plan_name")} <span class="text-danger">*</span></label><input id="plName" class="form-control" required value="${esc(v("name"))}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="plPrice">${t("price_per_student")}</label><input id="plPrice" type="number" min="0" step="0.5" class="form-control" value="${v("pricePerStudent")}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="plMin">${t("min_monthly")}</label><input id="plMin" type="number" min="0" step="1" class="form-control" value="${v("minMonthly")}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="plMaxS">${t("max_students")}</label><input id="plMaxS" type="number" min="0" step="1" class="form-control" value="${v("maxStudents")}" placeholder="${t("unlimited")}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="plMaxB">${t("max_branches")}</label><input id="plMaxB" type="number" min="0" step="1" class="form-control" value="${v("maxBranches")}" placeholder="${t("unlimited")}"></div>
      <div class="col-12 small text-muted">${t("plan_form_hint")}</div>
      <div class="col-12 d-flex gap-2 align-items-center"><button type="submit" class="btn btn-brand btn-wide">${t("save")}</button><span class="small" data-msg role="status"></span></div>
    </form></div>`);
  const f = panel.el.querySelector("#planF"), msg = panel.el.querySelector("[data-msg]");
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const data = { name: f.plName.value.trim(), pricePerStudent: num(f.plPrice.value) || 0, minMonthly: num(f.plMin.value) || 0,
      maxStudents: num(f.plMaxS.value) || 0, maxBranches: num(f.plMaxB.value) || 0 };
    if (!data.name || data.pricePerStudent < 0 || data.minMonthly < 0) { msg.className = "small text-danger"; msg.textContent = t("required"); return; }
    try {
      if (p) await fs.updateDoc(fs.doc(db, "plans", p.id), { ...data, updatedAt: fs.serverTimestamp() });
      else await fs.addDoc(fs.collection(db, "plans"), { ...data, status: "active", createdAt: fs.serverTimestamp() });
      panel.close(); done();
    } catch (e) { console.error(e); msg.className = "small text-danger"; msg.textContent = `${t("err_generic")} (${e.code || e.message})`; }
  });
}

// ===== ملخص الفوترة لكل أكاديمية (للجدول) =====
async function invoicesOf(tid) {
  const s = await fs.getDocs(fs.query(fs.collection(db, "platformInvoices"), fs.where("tenantId", "==", tid))).catch(() => ({ docs: [] }));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.cycleStart).localeCompare(String(a.cycleStart)));
}
export async function summary(tid) {
  const billing = await BL.loadBilling(tid);
  const cyc = BL.currentCycle(billing);
  const [usage, invoices, branches] = await Promise.all([
    BL.loadCycleUsage(tid, cyc.start), invoicesOf(tid),
    fs.getDocs(fs.collection(db, "tenants", tid, "branches")).then((s) => s.docs.filter((d) => !d.data().deleted).length).catch(() => 0)
  ]);
  const peak = usage ? usage.peak || 0 : 0, current = usage ? usage.current ?? peak : 0;
  const snap = billing && billing.activatedAt ? billing.snapshot : null;
  const done = new Set(invoices.filter((i) => i.status !== "cancelled").map((i) => i.cycleStart));
  const due = billing && billing.activatedAt ? BL.cycles(billing).filter((c) => c.end < BL.todayIso() && !done.has(c.start)) : [];
  return { billing, snap, cyc, usage, peak, current, invoices, due, branches, amount: BL.amountFor(snap, peak),
    unpaid: invoices.filter((i) => i.status === "unpaid").length,
    overStudents: !!(snap && snap.maxStudents && current > snap.maxStudents), overBranches: !!(snap && snap.maxBranches && branches > snap.maxBranches) };
}
export function summaryCell(s) {
  if (!s) return "…";
  const head = s.snap ? `<div class="fw-semibold">${esc(s.billing.planName || t("custom_pricing"))}${s.billing.isCustom ? ` <span class="badge text-bg-light">${t("custom_pricing")}</span>` : ""}</div>`
    : `<div class="text-muted">${t("billing_free")}</div>`;
  return `${head}<div class="small text-muted" dir="ltr">${fmtIso(s.cyc.start)} → ${fmtIso(s.cyc.end)}</div>
    <div class="ac-nums"><span>${t("peak_short")} <b>${s.peak}</b></span><span>${t("now_short")} <b>${s.current}</b></span>${s.amount ? `<span>${t("expected_short")} <b>${money(s.amount.total)}</b></span>` : ""}</div>`;
}
export function summaryFlags(s) {
  if (!s) return "";
  return [s.overStudents || s.overBranches ? `<span class="badge text-bg-warning"><i class="bi bi-exclamation-triangle"></i> ${t("over_limit")}</span>` : "",
    s.unpaid ? `<span class="badge text-bg-danger"><i class="bi bi-receipt"></i> ${t("unpaid_invoices").replace("{n}", s.unpaid)}</span>` : "",
    s.due.length ? `<span class="badge text-bg-info"><i class="bi bi-hourglass-bottom"></i> ${t("invoice_due")}</span>` : ""].join("");
}

// العد اليومي من جهاز المالك (الرقم ده اللي تقدر تثق فيه)
export async function recordAll(tenants, onEach) {
  for (const x of tenants.filter((y) => y.status === "active")) {
    try { await BL.recordUsage(x.id, { by: "owner" }); } catch (e) { console.error("usage", x.name, e); }
    if (onEach) onEach(x);
  }
}

// ===== صفحة فوترة أكاديمية =====
export async function openBilling(x, panel, onChange) {
  panel.open(`<div class="card card-soft p-4"><div class="spinner-border spinner-border-sm"></div></div>`);
  const [s, plans] = await Promise.all([summary(x.id), loadPlans()]);
  const b = s.billing || {}, snap = s.snap || {}, active = !!s.snap;
  const livePlans = plans.filter((p) => p.status !== "archived" || p.id === b.planId);
  panel.open(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-3"><h2 class="h5 fw-bold mb-0"><i class="bi bi-receipt text-brand"></i> ${t("billing")}: ${esc(x.name)}</h2>
      <button type="button" class="btn-close ms-auto" data-close aria-label="${t("close")}"></button></div>

    <div class="row g-3 mb-4">
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("current_cycle")}</span><span class="st-value fs-6" dir="ltr">${fmtIso(s.cyc.start)} → ${fmtIso(s.cyc.end)}</span></div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("active_now")}</span><span class="st-value">${s.current}</span></div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("cycle_peak")}</span><span class="st-value">${s.peak}</span>${s.usage && s.usage.peakDate ? `<span class="small text-muted" dir="ltr">${fmtIso(s.usage.peakDate)}</span>` : ""}</div></div>
      <div class="col-6 col-md-3"><div class="stat-tile"><span class="st-label">${t("expected_amount")}</span><span class="st-value">${s.amount ? money(s.amount.total) : "—"}</span>${s.amount && s.amount.usedMin ? `<span class="small text-muted">${t("min_applied")}</span>` : ""}</div></div>
    </div>
    ${s.usage && (s.usage.peakCodes || []).length ? `<details class="small mb-4"><summary>${t("peak_codes")} (${s.usage.peakCodes.length})</summary><div class="peak-codes mt-2">${s.usage.peakCodes.map((c) => `<bdi class="code-chip">${esc(c)}</bdi>`).join(" ")}</div></details>` : ""}

    <h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("billing_settings")}</h3>
    ${active ? "" : `<p class="small text-muted mb-2">${t("billing_free_hint")}</p>`}
    <form id="blF" class="row g-3 mb-2" novalidate>
      <div class="col-md-4"><label class="form-label" for="blPlan">${t("plan")}</label>
        <select id="blPlan" class="form-select"><option value="">${t("choose_plan")}</option>${livePlans.map((p) => `<option value="${p.id}" ${p.id === b.planId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
      <div class="col-6 col-md-2"><label class="form-label" for="blPrice">${t("price_per_student")}</label><input id="blPrice" type="number" min="0" step="0.5" class="form-control" value="${snap.pricePerStudent ?? ""}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="blMin">${t("min_monthly")}</label><input id="blMin" type="number" min="0" class="form-control" value="${snap.minMonthly ?? ""}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="blMaxS">${t("max_students")}</label><input id="blMaxS" type="number" min="0" class="form-control" value="${snap.maxStudents || ""}" placeholder="${t("unlimited")}"></div>
      <div class="col-6 col-md-2"><label class="form-label" for="blMaxB">${t("max_branches")}</label><input id="blMaxB" type="number" min="0" class="form-control" value="${snap.maxBranches || ""}" placeholder="${t("unlimited")}"></div>
      <div class="col-6 col-md-4"><label class="form-label" for="blAct">${t("billing_start")}</label><input id="blAct" type="date" class="form-control" value="${b.activatedAt || BL.todayIso()}" ${s.invoices.length ? "disabled" : ""}></div>
      <div class="col-12 small text-muted">${t("billing_snapshot_hint")}</div>
      <div class="col-12 d-flex flex-wrap gap-2 align-items-center">
        <button type="submit" class="btn btn-brand btn-wide">${active ? t("save") : t("start_billing")}</button>
        ${active && !s.invoices.length ? `<button type="button" class="btn btn-outline-secondary btn-wide" id="blFree">${t("make_free")}</button>` : ""}
        <span class="small" data-msg role="status"></span></div>
    </form>
    ${active ? `<form id="extF" class="d-flex flex-wrap gap-2 align-items-end mb-4">
      <div><label class="form-label small" for="extEnd">${t("extend_cycle")}</label><input id="extEnd" type="date" class="form-control form-control-sm" value="${s.cyc.end}" min="${s.cyc.start}"></div>
      <button type="submit" class="btn btn-sm btn-outline-primary btn-wide">${t("save")}</button></form>` : ""}

    <h3 class="h6 fw-bold mb-2 pt-3 border-top">${t("invoices")}</h3>
    ${s.due.length ? `<div class="alert alert-info py-2 d-flex flex-wrap align-items-center gap-2">${t("cycle_ended_no_invoice")} <b dir="ltr">${fmtIso(s.due[0].start)} → ${fmtIso(s.due[0].end)}</b>
      <button type="button" class="btn btn-sm btn-brand btn-wide ms-auto" id="issue">${t("issue_invoice")}</button></div>` : ""}
    <div id="invList">${invoiceTable(s.invoices, true)}</div>
    <div id="invForm"></div>
  </div>`);
  const el = panel.el, msg = el.querySelector("[data-msg]");
  const say = (text, cls = "") => { msg.className = `small ${cls}`; msg.textContent = text; };
  const refresh = () => { onChange(); openBilling(x, panel, onChange); };
  const f = el.querySelector("#blF");
  f.blPlan.addEventListener("change", () => {
    const p = plans.find((y) => y.id === f.blPlan.value);
    if (!p) return;
    f.blPrice.value = p.pricePerStudent; f.blMin.value = p.minMonthly; f.blMaxS.value = p.maxStudents || ""; f.blMaxB.value = p.maxBranches || "";
  });
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const p = plans.find((y) => y.id === f.blPlan.value);
    const snapNew = { pricePerStudent: num(f.blPrice.value) || 0, minMonthly: num(f.blMin.value) || 0, maxStudents: num(f.blMaxS.value) || 0, maxBranches: num(f.blMaxB.value) || 0 };
    if (!p && !f.blPrice.value) { say(t("choose_plan"), "text-danger"); return; }
    // الأسعار بتتنسخ، فتعديل الباقة بعدين مش بيغيّر سعر الأكاديمية دي
    const isCustom = !p || LIMIT_KEYS.some((k) => Number(p[k] || 0) !== Number(snapNew[k] || 0));
    try {
      await fs.setDoc(BL.billingRef(x.id), { planId: p ? p.id : "", planName: p ? p.name : t("custom_pricing"), snapshot: snapNew, isCustom,
        activatedAt: b.activatedAt && s.invoices.length ? b.activatedAt : f.blAct.value || BL.todayIso(), overrides: b.overrides || {}, updatedAt: fs.serverTimestamp() });
      // الدورة ممكن تتغير مع تاريخ البداية: نعد دلوقتي عشان القمة متبانش صفر
      await BL.recordUsage(x.id, { by: "owner" }).catch((e) => console.error(e));
      refresh();
    } catch (e) { console.error(e); say(`${t("err_generic")} (${e.code || e.message})`, "text-danger"); }
  });
  el.querySelector("#blFree")?.addEventListener("click", async () => { await fs.deleteDoc(BL.billingRef(x.id)); refresh(); });
  el.querySelector("#extF")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const end = ev.target.extEnd.value;
    if (!end || end < s.cyc.start) return;
    await fs.updateDoc(BL.billingRef(x.id), { [`overrides.${s.cyc.start}`]: end });
    refresh();
  });
  el.querySelector("#issue")?.addEventListener("click", async (ev) => {
    ev.currentTarget.disabled = true;
    try { await issueInvoice(x, s.billing, s.due[0]); refresh(); }
    catch (e) { console.error(e); say(`${t("err_generic")} (${e.code || e.message})`, "text-danger"); ev.currentTarget.disabled = false; }
  });
  el.querySelectorAll("[data-pay]").forEach((btn) => btn.addEventListener("click", () => payForm(s.invoices.find((i) => i.id === btn.dataset.pay), el.querySelector("#invForm"), refresh)));
  el.querySelectorAll("[data-icancel]").forEach((btn) => btn.addEventListener("click", () => cancelForm(s.invoices.find((i) => i.id === btn.dataset.icancel), el.querySelector("#invForm"), refresh)));
}

export function invoiceTable(list, owner = false) {
  if (!list.length) return `<p class="text-muted small mb-0">${t("no_invoices")}</p>`;
  return `<div class="table-responsive"><table class="table table-sm align-middle mb-0 stackable">
    <thead><tr><th>${t("invoice_no")}</th><th>${t("cycle")}</th><th>${t("cycle_peak")}</th><th>${t("total")}</th><th>${t("status")}</th>${owner ? "<th></th>" : ""}</tr></thead>
    <tbody>${list.map((i) => `<tr><td class="font-monospace small" data-label="${t("invoice_no")}">${esc(i.no)}</td><td class="small" dir="ltr" data-label="${t("cycle")}">${fmtIso(i.cycleStart)} → ${fmtIso(i.cycleEnd)}</td>
      <td data-label="${t("cycle_peak")}">${i.peak}${i.peakDate ? ` <span class="small text-muted" dir="ltr">(${fmtIso(i.peakDate)})</span>` : ""}</td>
      <td class="fw-semibold" data-label="${t("total")}">${money(i.total)}<div class="small text-muted fw-normal">${i.usedMin ? t("min_applied") : `${i.peak} × ${money(i.pricePerStudent)}`}</div></td>
      <td data-label="${t("status")}"><span class="badge ${i.status === "paid" ? "text-bg-success" : i.status === "cancelled" ? "text-bg-secondary" : "text-bg-danger"}">${t("inv_" + i.status)}</span>
        ${i.status === "paid" && i.payment ? `<div class="small text-muted">${fmtIso(i.payment.date)} · ${t("pm_" + i.payment.method)}${i.payment.ref ? ` · ${esc(i.payment.ref)}` : ""}</div>` : ""}
        ${i.status === "cancelled" ? `<div class="small text-muted">${esc(i.cancelReason || "")}</div>` : ""}</td>
      ${owner ? `<td class="text-end" data-label="">${i.status === "unpaid" ? `<button class="btn btn-sm btn-success btn-wide" data-pay="${i.id}">${t("record_payment")}</button>
        <button class="btn btn-sm btn-outline-secondary" data-icancel="${i.id}">${t("cancel_invoice")}</button>` : ""}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}

// رقم الفاتورة: INV-2027-0001 (عداد واحد للمنصة كلها)
async function issueInvoice(x, billing, cyc) {
  const usage = await BL.loadCycleUsage(x.id, cyc.start);
  const peak = usage ? usage.peak || 0 : 0;
  const a = BL.amountFor(billing.snapshot, peak);
  const year = cyc.end.slice(0, 4);
  const cRef = fs.doc(db, "platform", "counters"), iRef = fs.doc(fs.collection(db, "platformInvoices"));
  await fs.runTransaction(db, async (tx) => {
    const c = await tx.get(cRef);
    const n = ((c.exists() && c.data()["inv" + year]) || 0) + 1;
    tx.set(cRef, { ["inv" + year]: n }, { merge: true });
    tx.set(iRef, {
      no: `INV-${year}-${String(n).padStart(4, "0")}`, tenantId: x.id, tenantName: x.name,
      cycleStart: cyc.start, cycleEnd: cyc.end, planId: billing.planId || "", planName: billing.planName || "", snapshot: billing.snapshot,
      peak, peakDate: usage ? usage.peakDate || "" : "", peakCodes: usage ? usage.peakCodes || [] : [],
      pricePerStudent: billing.snapshot.pricePerStudent, studentsAmount: a.students, minMonthly: a.min, usedMin: a.usedMin, total: a.total,
      status: "unpaid", issuedAt: fs.serverTimestamp()
    });
  });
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
