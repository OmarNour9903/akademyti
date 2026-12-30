import "./update-check.js?v=20261230190627";
import { db, fs, createAccount } from "./firebase.js?v=20261230190627";
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261230190627";
import { requireSession, logout } from "./session.js?v=20261230190627";
import * as B from "./backup.js?v=20261230190627";
import * as OB from "./owner-billing.js?v=20261230190627";

applyI18n();
document.getElementById("langBtn").addEventListener("click", () => { toggleLang(); loadTenants(); });
document.getElementById("logoutBtn").addEventListener("click", logout);
await requireSession(["owner"]);

const alertBox = document.getElementById("alertBox");
const showAlert = (msg, type = "danger") => { alertBox.className = `alert alert-${type}`; alertBox.textContent = msg; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const panel = document.getElementById("wipeBox");
const closePanel = () => { panel.classList.add("d-none"); panel.innerHTML = ""; };
const openPanel = (html) => {
  panel.classList.remove("d-none"); panel.innerHTML = html;
  panel.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closePanel));
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
};
const panelApi = { open: openPanel, close: closePanel, el: panel };
let tenants = [];

// ===== الاشتراك: النوع وتاريخ البداية والنهاية =====
const PLANS = ["trial", "paid", "yearly", "lifetime"];
const TRIAL_DAYS = 14;
const planOf = (x) => (!x.plan || x.plan === "founder" ? "lifetime" : x.plan);
const asDate = (ts) => (ts && ts.toDate ? ts.toDate() : null);
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "");
const fmtD = (d) => (d ? d.toLocaleDateString("en-GB") : "—");
const daysLeft = (x) => { const e = asDate(x.endDate); return e ? Math.ceil((e.getTime() - Date.now()) / 86400000) : null; };
const dayStart = (iso) => fs.Timestamp.fromDate(new Date(`${iso}T00:00:00`));
const dayEnd = (iso) => fs.Timestamp.fromDate(new Date(`${iso}T23:59:59`));
function defaultEnd(plan, startIso) {
  // المدفوع: نهايته بتتحدد من الفوترة (أو يدوي)
  if (plan === "lifetime" || plan === "paid" || !startIso) return "";
  const d = new Date(`${startIso}T00:00:00`);
  if (plan === "yearly") { d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() - 1); } else d.setDate(d.getDate() + TRIAL_DAYS - 1);
  return isoDay(d);
}
function subBadge(x) {
  const n = daysLeft(x);
  if (n === null) return `<span class="badge text-bg-light">${t("sub_open")}</span>`;
  if (n <= 0) return `<span class="badge text-bg-danger">${t("sub_expired")}</span>`;
  return `<span class="badge ${n <= 7 ? "text-bg-warning" : "text-bg-success"}">${t("sub_days_left").replace("{n}", n)}</span>`;
}

// ===== التبويبات: الأكاديميات / الباقات / أكاديمية جديدة =====
const tabs = [...document.querySelectorAll("[data-tab]")];
function showTab(name) {
  tabs.forEach((b) => { const on = b.dataset.tab === name; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
  document.querySelectorAll("[data-pane]").forEach((p) => p.classList.toggle("d-none", p.dataset.pane !== name));
  closePanel();
}
tabs.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

const backupTxt = (x) => (x.lastBackupAt ? asDate(x.lastBackupAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");
const stat = (icon, label, id) => `<div class="col-6 col-lg-3"><div class="stat-tile owner-stat"><span class="st-label"><i class="bi ${icon}"></i> ${label}</span><span class="st-value" id="${id}">…</span></div></div>`;

async function loadTenants() {
  const rows = document.getElementById("tenantRows");
  const snap = await fs.getDocs(fs.query(fs.collection(db, "tenants"), fs.orderBy("createdAt", "desc")));
  tenants = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // الأكاديميات اللي على تجربة من قبل التعديل ده: نسجّل نهاية التجربة
  tenants.filter((x) => x.plan === "trial" && x.endDate && !x.trialEnd).forEach((x) => {
    x.trialEnd = isoDay(asDate(x.endDate));
    fs.updateDoc(fs.doc(db, "tenants", x.id), { trialEnd: x.trialEnd }).catch((e) => console.error(e));
  });
  const stats = document.getElementById("ownerStats");
  if (!tenants.length) { stats.innerHTML = ""; rows.innerHTML = `<div class="col-12"><div class="card card-soft p-4 text-muted text-center">${t("no_academies")}</div></div>`; return; }
  stats.innerHTML = stat("bi-buildings", t("academies_active"), "stAc") + stat("bi-people", t("active_now"), "stSt")
    + stat("bi-cash-coin", t("expected_this_cycle"), "stAm") + stat("bi-receipt", t("unpaid_short"), "stUn");
  rows.innerHTML = tenants.map((x, i) => `<div class="col-md-6 col-xxl-4"><article class="card card-soft academy-card h-100">
    <header class="ac-head">
      <div class="min-w-0"><h2 class="h6 fw-bold mb-1">${esc(x.name)}</h2><div class="small text-muted text-truncate" dir="ltr">${esc(x.adminEmail || "-")}</div></div>
      <span class="badge ${x.status === "active" ? "text-bg-success" : "text-bg-secondary"}">${esc(t(x.status))}</span>
    </header>
    <dl class="ac-facts">
      <div><dt>${t("subscription")}</dt><dd><div class="d-flex flex-wrap align-items-center gap-2">${t("plan_" + planOf(x))} ${subBadge(x)}</div>
        ${x.startDate || x.endDate ? `<div class="small text-muted" dir="ltr">${fmtD(asDate(x.startDate))} → ${fmtD(asDate(x.endDate))}</div>` : ""}</dd></div>
      <div><dt>${t("billing")}</dt><dd data-bill="${i}"><span class="placeholder-glow"><span class="placeholder col-8"></span></span></dd></div>
      <div><dt>${t("last_backup")}</dt><dd dir="ltr" class="text-muted small">${backupTxt(x)}</dd></div>
    </dl>
    <div class="ac-flags" data-flags="${i}"></div>
    <footer class="ac-actions">
      <div class="ac-main">
        <button class="btn btn-outline-primary" data-billing="${i}"><i class="bi bi-receipt"></i><span>${t("billing")}</span></button>
        <button class="btn btn-outline-primary" data-plan="${i}"><i class="bi bi-calendar2-check"></i><span>${t("subscription")}</span></button>
        <button class="btn btn-outline-secondary" data-bk="${i}"><i class="bi bi-cloud-arrow-down"></i><span>${t("backups")}</span></button>
        <button class="btn btn-outline-secondary" data-del="${i}"><i class="bi bi-trash3"></i><span>${t("deleted_items")}</span></button>
      </div>
      <div class="ac-more">
        <button class="btn btn-sm btn-link text-secondary" data-status="${i}"><i class="bi ${x.status === "active" ? "bi-pause-circle" : "bi-play-circle"}"></i> ${x.status === "active" ? t("suspend") : t("activate")}</button>
        <button class="btn btn-sm btn-link text-danger" data-wipe="${i}"><i class="bi bi-eraser"></i> ${t("wipe_data")}</button>
      </div>
    </footer>
  </article></div>`).join("");
  rows.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => openPlan(tenants[b.dataset.plan])));
  rows.querySelectorAll("[data-billing]").forEach((b) => b.addEventListener("click", () => OB.openBilling(tenants[b.dataset.billing], panelApi, loadTenants)));
  rows.querySelectorAll("[data-bk]").forEach((b) => b.addEventListener("click", () => openBackups(tenants[b.dataset.bk])));
  rows.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => openDeleted(tenants[b.dataset.del])));
  rows.querySelectorAll("[data-wipe]").forEach((b) => b.addEventListener("click", () => openWipe(tenants[b.dataset.wipe].id, tenants[b.dataset.wipe])));
  rows.querySelectorAll("[data-status]").forEach((b) => b.addEventListener("click", async () => {
    const x = tenants[b.dataset.status];
    b.disabled = true;
    await fs.updateDoc(fs.doc(db, "tenants", x.id), { status: x.status === "active" ? "suspended" : "active" });
    loadTenants();
  }));
  // الفوترة لكل أكاديمية + الأرقام اللي فوق
  const sums = await Promise.all(tenants.map((x, i) => OB.summary(x.id).then((s) => {
    const c = rows.querySelector(`[data-bill="${i}"]`), f = rows.querySelector(`[data-flags="${i}"]`);
    if (c) c.innerHTML = OB.summaryCell(s);
    if (f) f.innerHTML = OB.summaryFlags(s);
    return s;
  }).catch((e) => { console.error(e); const c = rows.querySelector(`[data-bill="${i}"]`); if (c) c.textContent = "—"; return null; })));
  const ok = sums.filter(Boolean);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.innerHTML = v; };
  set("stAc", `${tenants.filter((x) => x.status === "active").length} <small class="text-muted fs-6">/ ${tenants.length}</small>`);
  set("stSt", ok.reduce((a, s) => a + (s.current || 0), 0));
  set("stAm", `${Math.round(ok.reduce((a, s) => a + (s.amount ? s.amount.total : 0), 0)).toLocaleString("en-US")} <small class="fs-6">${t("currency")}</small>`);
  const unpaid = ok.reduce((a, s) => a + s.unpaid, 0);
  set("stUn", unpaid ? `<span class="text-danger">${unpaid}</span>` : "0");
  backupUsage();
}

function openPlan(x) {
  const plan = planOf(x), start = isoDay(asDate(x.startDate)) || isoDay(new Date());
  const hist = (x.planHistory || []).slice(-6).reverse();
  openPanel(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-3"><h2 class="h5 fw-bold mb-0"><i class="bi bi-calendar2-check text-brand"></i> ${t("subscription")}: ${esc(x.name)}</h2>
      <button type="button" class="btn-close ms-auto" id="pClose" aria-label="${t("close")}"></button></div>
    <form id="planForm" class="row g-3" novalidate>
      <div class="col-md-4"><label class="form-label" for="pPlan">${t("plan_type")}</label>
        <select id="pPlan" class="form-select">${PLANS.map((p) => `<option value="${p}" ${p === plan ? "selected" : ""}>${t("plan_" + p)}</option>`).join("")}</select></div>
      <div class="col-6 col-md-4"><label class="form-label" for="pStart">${t("sub_start")}</label><input id="pStart" type="date" class="form-control" value="${start}"></div>
      <div class="col-6 col-md-4"><label class="form-label" for="pEnd">${t("sub_end")}</label><input id="pEnd" type="date" class="form-control" value="${isoDay(asDate(x.endDate))}"></div>
      <div class="col-12"><label class="form-label" for="pNote">${t("notes")}</label><input id="pNote" class="form-control" value="${esc(x.planNote || "")}" placeholder="${t("plan_note_ph")}"></div>
      <div class="col-12 small text-muted">${t("sub_rule")}</div>
      <div class="col-12 d-flex flex-wrap gap-2 align-items-center">
        <button type="submit" class="btn btn-brand btn-wide">${t("save")}</button>
        <button type="button" class="btn btn-outline-success btn-wide" id="pRenew"><i class="bi bi-arrow-repeat"></i> ${t("renew_year")}</button>
        <span id="pMsg" class="small" role="status"></span>
      </div>
    </form>
    ${hist.length ? `<h3 class="h6 fw-bold mt-4 mb-2">${t("plan_history")}</h3><ul class="small mb-0">${hist.map((h) => `<li>${esc(h.at || "")}: ${t("plan_" + h.plan)} — ${esc(h.start || "")} → ${esc(h.end || t("sub_open"))}${h.note ? ` (${esc(h.note)})` : ""}</li>`).join("")}</ul>` : ""}
  </div>`);
  const f = panel.querySelector("#planForm"), pPlan = f.querySelector("#pPlan"), pStart = f.querySelector("#pStart"), pEnd = f.querySelector("#pEnd"), msg = f.querySelector("#pMsg");
  const sync = (fill) => { pEnd.disabled = pPlan.value === "lifetime"; if (pEnd.disabled) pEnd.value = ""; else if (fill || !pEnd.value) pEnd.value = defaultEnd(pPlan.value, pStart.value); };
  pPlan.addEventListener("change", () => sync(true));
  pStart.addEventListener("change", () => sync(true));
  sync(false);
  panel.querySelector("#pClose").addEventListener("click", closePanel);
  // تجديد سنة: من بعد آخر يوم في الاشتراك الحالي (أو من النهارده لو كان خلص)
  f.querySelector("#pRenew").addEventListener("click", () => {
    const end = asDate(x.endDate), today = new Date();
    const from = end && end > today ? new Date(end.getTime() + 86400000) : today;
    pPlan.value = "yearly"; pStart.value = isoDay(from); sync(true);
  });
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const p = pPlan.value, s = pStart.value, e = p === "lifetime" ? "" : pEnd.value;
    if (!s || (p !== "lifetime" && (!e || e < s))) { msg.className = "small text-danger"; msg.textContent = t("err_sub_dates"); return; }
    const note = f.querySelector("#pNote").value.trim();
    msg.className = "small"; msg.textContent = "…";
    try {
      await fs.updateDoc(fs.doc(db, "tenants", x.id), {
        plan: p, startDate: dayStart(s), endDate: e ? dayEnd(e) : null, planNote: note, ...(p === "trial" && e ? { trialEnd: e } : {}),
        planHistory: fs.arrayUnion({ plan: p, start: s, end: e, note, at: isoDay(new Date()) })
      });
      msg.className = "small text-success fw-semibold"; msg.textContent = t("saved");
      await loadTenants();
    } catch (err) { console.error(err); msg.className = "small text-danger"; msg.textContent = `${t("err_generic")} (${err.code || err.message})`; }
  });
}

// ===== النسخ الاحتياطية والاسترجاع =====
const kindLabel = (k) => t("bk_" + (k || "manual"));
const sizeKb = (n) => `${Math.max(1, Math.round((n || 0) / 1024))} KB`;
const collName = (c) => (c === B.USERS_KEY ? t("bk_users") : t(c) !== c ? t(c) : t("wc_" + c) !== "wc_" + c ? t("wc_" + c) : c);

async function openBackups(x) {
  openPanel(`<div class="card card-soft p-4">
    <div class="d-flex flex-wrap align-items-center gap-2 mb-2"><h2 class="h5 fw-bold mb-0"><i class="bi bi-cloud-arrow-down text-brand"></i> ${t("backups")}: ${esc(x.name)}</h2>
      <button type="button" class="btn btn-brand btn-sm btn-wide ms-auto" id="bkNow"><i class="bi bi-plus-lg"></i> ${t("backup_now")}</button>
      <button type="button" class="btn-close" id="bkClose" aria-label="${t("close")}"></button></div>
    <p class="small text-muted mb-3">${t("backups_hint")}</p>
    <div id="bkMsg" class="small mb-2" role="status"></div>
    <div id="bkList"><div class="spinner-border spinner-border-sm"></div></div>
    <div id="bkRestore" class="mt-4"></div></div>`);
  panel.querySelector("#bkClose").addEventListener("click", closePanel);
  const msg = panel.querySelector("#bkMsg");
  const say = (text, cls = "") => { msg.className = `small mb-2 ${cls}`; msg.textContent = text; };
  panel.querySelector("#bkNow").addEventListener("click", async (ev) => {
    ev.currentTarget.disabled = true;
    try {
      await B.makeBackup(x.id, { kind: "manual", by: t("owner_label"), onStep: (c) => say(`${t("backing_up")} ${collName(c)}…`) });
      await B.pruneBackups(x.id, { owner: true });
      say(t("backup_done"), "text-success fw-semibold");
      drawList();
    } catch (e) { console.error(e); say(`${t("err_generic")} (${esc(e.code || e.message)})`, "text-danger"); }
    ev.currentTarget.disabled = false;
  });
  const drawList = async () => {
    const box = panel.querySelector("#bkList");
    const list = await B.listBackups(x.id).catch((e) => { console.error(e); return []; });
    if (!list.length) { box.innerHTML = `<p class="text-muted mb-0">${t("no_backups")}</p>`; return; }
    box.innerHTML = `<div class="table-responsive"><table class="table table-sm align-middle mb-0 stackable">
      <thead><tr><th>${t("date")}</th><th>${t("type")}</th><th>${t("bk_contents")}</th><th>${t("size")}</th><th></th></tr></thead>
      <tbody>${list.map((b, i) => `<tr><td dir="ltr" class="text-nowrap" data-label="${t("date")}">${b.createdAt ? asDate(b.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "…"}</td>
        <td data-label="${t("type")}">${esc(kindLabel(b.kind))}${b.by ? `<div class="small text-muted">${esc(b.by)}</div>` : ""}</td>
        <td class="small" data-label="${t("bk_contents")}">${["students", "groups", "enrollments", "payments"].map((c) => `${collName(c)}: <b>${(b.counts || {})[c] ?? 0}</b>`).join(" · ")}</td>
        <td class="small" data-label="${t("size")}">${sizeKb(b.size)}</td>
        <td class="text-end text-nowrap" data-label=""><button class="btn btn-sm btn-outline-secondary" data-dl="${i}" title="${t("download")}" aria-label="${t("download")}"><i class="bi bi-download"></i></button>
          <button class="btn btn-sm btn-outline-primary btn-wide" data-rs="${i}"><i class="bi bi-arrow-counterclockwise"></i> ${t("restore")}</button></td></tr>`).join("")}</tbody></table></div>`;
    box.querySelectorAll("[data-dl]").forEach((b) => b.addEventListener("click", async () => {
      const bk = list[b.dataset.dl];
      b.disabled = true;
      try {
        const payload = await B.loadBackup(x.id, bk.id);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
        a.download = `backup-${x.name}-${isoDay(asDate(bk.createdAt) || new Date())}.json`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      } catch (e) { console.error(e); say(t("err_generic"), "text-danger"); }
      b.disabled = false;
    }));
    box.querySelectorAll("[data-rs]").forEach((b) => b.addEventListener("click", () => openRestore(x, list[b.dataset.rs], say, drawList)));
  };
  drawList();
}

async function openRestore(x, bk, say, drawList) {
  const box = panel.querySelector("#bkRestore");
  const when = bk.createdAt ? asDate(bk.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "";
  box.innerHTML = `<div class="spinner-border spinner-border-sm"></div> ${t("comparing")}`;
  box.scrollIntoView({ behavior: "smooth", block: "start" });
  let payload, diffs;
  try {
    payload = await B.loadBackup(x.id, bk.id);
    diffs = {};
    for (const c of [...B.BACKUP_COLLS, B.USERS_KEY]) diffs[c] = await B.diffColl(x.id, payload, c);
  } catch (e) { console.error(e); box.innerHTML = `<p class="text-danger">${t("err_generic")} (${e.code || e.message})</p>`; return; }
  const rows = Object.entries(diffs).filter(([, d]) => d.missing.length || d.changed.length || d.added.length);
  box.innerHTML = `<h3 class="h6 fw-bold mb-1">${t("restore_from")} <bdi dir="ltr">${esc(when)}</bdi></h3>
    <p class="small text-muted mb-2">${t("restore_hint")}</p>
    ${rows.length ? `<div class="table-responsive"><table class="table table-sm align-middle stackable">
      <thead><tr><th>${t("section")}</th><th>${t("bk_missing")}</th><th>${t("bk_changed")}</th><th>${t("bk_added")}</th><th></th></tr></thead>
      <tbody>${rows.map(([c, d]) => `<tr><td data-label="${t("section")}" class="fw-semibold">${esc(collName(c))}</td><td data-label="${t("bk_missing")}" class="${d.missing.length ? "text-danger fw-semibold" : ""}">${d.missing.length}</td><td data-label="${t("bk_changed")}">${d.changed.length}</td><td data-label="${t("bk_added")}" class="text-muted">${d.added.length}</td>
        <td class="text-end" data-label="">${d.missing.length || d.changed.length ? `<button class="btn btn-sm btn-outline-primary btn-wide" data-pick="${c}">${t("choose_items")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <div id="pickBox"></div>` : `<p class="text-success">${t("bk_same")}</p>`}
    <div class="card p-3 mt-3 wipe-card">
      <h4 class="h6 fw-bold text-danger mb-1"><i class="bi bi-exclamation-octagon"></i> ${t("restore_full")}</h4>
      <p class="small mb-2">${t("restore_full_hint")}</p>
      <label class="form-label small" for="rsName">${t("wipe_type_name")} <b>${esc(x.name)}</b></label>
      <div class="d-flex flex-wrap gap-2"><input id="rsName" class="form-control w-auto flex-grow-1" autocomplete="off">
        <button type="button" class="btn btn-danger btn-wide" id="rsGo" disabled>${t("restore_full")}</button></div>
    </div>`;
  box.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => pick(b.dataset.pick)));
  const name = box.querySelector("#rsName"), go = box.querySelector("#rsGo");
  name.addEventListener("input", () => { go.disabled = name.value.trim() !== x.name; });
  go.addEventListener("click", async () => {
    go.disabled = true; name.disabled = true;
    try {
      // قبل ما نرجّع: نسخة من الوضع الحالي، عشان لو الاسترجاع نفسه كان غلط
      await B.makeBackup(x.id, { kind: "before_restore", by: t("owner_label"), onStep: (c) => say(`${t("backing_up")} ${collName(c)}…`) });
      await B.restoreFull(x.id, payload, (c) => say(`${t("restoring")} ${collName(c)}…`));
      say(t("restore_done"), "text-success fw-semibold");
      box.innerHTML = "";
      drawList();
    } catch (e) { console.error(e); say(`${t("err_generic")} (${e.code || e.message})`, "text-danger"); go.disabled = false; name.disabled = false; }
  });

  function pick(c) {
    const d = diffs[c], src = payload.data[c] || {};
    const items = [...d.missing.map((id) => ({ id, kind: "missing" })), ...d.changed.map((id) => ({ id, kind: "changed" }))];
    const pb = box.querySelector("#pickBox");
    pb.innerHTML = `<div class="card p-3 mb-2"><div class="d-flex align-items-center gap-2 mb-2"><b>${esc(collName(c))}</b>
        <label class="small ms-auto"><input type="checkbox" class="form-check-input" id="pkAll"> ${t("select_all")}</label></div>
      <div class="pick-list">${items.map((it, i) => `<label class="d-flex gap-2 align-items-start py-1"><input type="checkbox" class="form-check-input mt-1" data-i="${i}">
        <span>${esc(B.docLabel(src[it.id]) || it.id)} <span class="badge ${it.kind === "missing" ? "text-bg-danger" : "text-bg-light"}">${t("bk_" + it.kind)}</span></span></label>`).join("")}</div>
      <div class="d-flex flex-wrap gap-2 align-items-center mt-2"><button type="button" class="btn btn-brand btn-sm btn-wide" id="pkGo" disabled>${t("restore_selected")}</button>
        <span class="small text-muted">${t("restore_selected_hint")}</span></div></div>`;
    const boxes = [...pb.querySelectorAll("[data-i]")], btn = pb.querySelector("#pkGo");
    const upd = () => { btn.disabled = !boxes.some((b) => b.checked); };
    boxes.forEach((b) => b.addEventListener("change", upd));
    pb.querySelector("#pkAll").addEventListener("change", (ev) => { boxes.forEach((b) => { b.checked = ev.target.checked; }); upd(); });
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const ids = boxes.filter((b) => b.checked).map((b) => items[b.dataset.i].id);
      try {
        await B.restoreDocs(x.id, payload, c, ids);
        say(`${t("restore_done")} (${ids.length})`, "text-success fw-semibold");
        openRestore(x, bk, say, drawList);
      } catch (e) { console.error(e); say(`${t("err_generic")} (${e.code || e.message})`, "text-danger"); btn.disabled = false; }
    });
  }
}

// ===== حجم النسخ الاحتياطية (عشان نعرف إمتى نقلل) =====
// حد الخطة المجانية: 1 جيجا تخزين و50 ألف قراءة في اليوم. كل نسخة بتقرا مستندات الأكاديمية كلها مرة واحدة.
async function backupUsage() {
  const el = document.getElementById("bkUsage");
  let size = 0, reads = 0;
  for (const x of tenants) {
    const list = await B.listBackups(x.id).catch(() => []);
    size += list.reduce((a, b) => a + (b.size || 0), 0);
    const last = list[0];
    if (last && last.counts) reads += Object.values(last.counts).reduce((a, n) => a + n, 0);
  }
  const mb = size / 1048576;
  el.innerHTML = `<i class="bi bi-hdd"></i> ${t("bk_usage").replace("{mb}", mb < 0.1 ? mb.toFixed(2) : mb.toFixed(1)).replace("{pct}", ((mb / 1024) * 100).toFixed(2))
    .replace("{reads}", reads.toLocaleString("en-US")).replace("{rpct}", ((reads / 50000) * 100).toFixed(1))}`;
}

// ===== المحذوفات لكل أكاديمية: اللي في السلة + اللي اتمسح نهائي (بيتحفظ 180 يوم) =====
const DEL_SOURCES = [
  ["departments", (x) => x.name], ["employees", (x) => `${x.code || ""} ${x.name || ""}`], ["courses", (x) => `${x.code || ""} ${x.name || ""}`],
  ["groups", (x) => `${x.code || ""} ${x.courseName || ""}`], ["students", (x) => `${x.code || ""} ${x.name || ""}`], ["instructors", (x) => `${x.code || ""} ${x.name || ""}`],
  ["sessions", (x) => `${x.groupCode || ""} — #${x.no || ""} (${x.date || ""})`], ["content", (x) => x.title], ["discipline", (x) => `${x.studentCode || ""} ${x.studentName || ""} — ${x.date || ""}`],
  ["branches", (x) => x.name], ["rooms", (x) => x.name]
];
async function openDeleted(x) {
  openPanel(`<div class="card card-soft p-4"><div class="spinner-border spinner-border-sm"></div></div>`);
  const items = [];
  for (const [c, title] of DEL_SOURCES) {
    const s = await fs.getDocs(fs.query(fs.collection(db, "tenants", x.id, c), fs.where("deleted", "==", true))).catch(() => ({ docs: [] }));
    s.docs.forEach((d) => items.push({ kind: "trash", coll: c, id: d.id, data: d.data(), label: title(d.data()), by: d.data().deletedBy, at: d.data().deletedAt }));
  }
  const arch = await fs.getDocs(fs.query(fs.collection(db, "tenants", x.id, "deletedArchive"), fs.orderBy("deletedAt", "desc"))).catch(() => ({ docs: [] }));
  arch.docs.forEach((d) => { const a = d.data(); if (!a.restoredAt) items.push({ kind: "purged", coll: a.coll, id: a.docId, archiveId: d.id, data: a.data, label: a.label, by: a.deletedBy, at: a.deletedAt }); });
  items.sort((a, b) => ((b.at && b.at.seconds) || 0) - ((a.at && a.at.seconds) || 0));
  const when = (ts) => (ts && ts.toDate ? ts.toDate().toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");
  openPanel(`<div class="card card-soft p-4">
    <div class="d-flex align-items-center gap-2 mb-1"><h2 class="h5 fw-bold mb-0"><i class="bi bi-trash3 text-brand"></i> ${t("deleted_items")}: ${esc(x.name)}</h2>
      <button type="button" class="btn-close ms-auto" data-close aria-label="${t("close")}"></button></div>
    <p class="small text-muted mb-3">${t("deleted_items_hint")}</p>
    <div id="delMsg" class="small mb-2" role="status"></div>
    ${items.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0 stackable">
      <thead><tr><th>${t("section")}</th><th>${t("item")}</th><th>${t("type")}</th><th>${t("deleted_by")}</th><th>${t("date")}</th><th></th></tr></thead>
      <tbody>${items.map((it, i) => `<tr><td data-label="${t("section")}">${esc(t(it.coll))}</td><td class="fw-semibold" data-label="${t("item")}">${esc(it.label || it.id)}</td>
        <td data-label="${t("type")}"><span class="badge ${it.kind === "purged" ? "text-bg-danger" : "text-bg-light"}">${t(it.kind === "purged" ? "del_purged" : "del_in_trash")}</span></td>
        <td class="small" data-label="${t("deleted_by")}">${esc(it.by || "—")}</td><td class="small" dir="ltr" data-label="${t("date")}">${when(it.at)}</td>
        <td class="text-end" data-label=""><button class="btn btn-sm btn-outline-success btn-wide" data-undel="${i}"><i class="bi bi-arrow-counterclockwise"></i> ${t("restore")}</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="text-muted mb-0">${t("no_deleted")}</p>`}
  </div>`);
  panel.querySelectorAll("[data-undel]").forEach((b) => b.addEventListener("click", async () => {
    const it = items[b.dataset.undel];
    const msg = panel.querySelector("#delMsg");
    b.disabled = true;
    try {
      const r = fs.doc(db, "tenants", x.id, it.coll, it.id);
      const back = { deleted: false, deletedAt: null, deletedBy: null };
      if (it.kind === "trash") await fs.updateDoc(r, back);
      else {
        await fs.setDoc(r, { ...B.unpack(it.data), ...back });
        await fs.updateDoc(fs.doc(db, "tenants", x.id, "deletedArchive", it.archiveId), { restoredAt: fs.serverTimestamp(), restoredBy: t("owner_label") });
      }
      // الموظف: حساب الدخول بتاعه يرجع شغال
      const uid = it.kind === "trash" ? it.data.uid : (it.data || {}).uid;
      if (it.coll === "employees" && uid) await fs.updateDoc(fs.doc(db, "users", uid), { status: "active" }).catch(() => {});
      await fs.addDoc(fs.collection(db, "tenants", x.id, "auditLog"), { action: "restore", entity: it.coll, entityId: it.id, label: it.label || "",
        before: null, after: null, actorUid: "owner", actorName: t("owner_label"), actorType: "owner", at: fs.serverTimestamp() }).catch(() => {});
      msg.className = "small mb-2 text-success fw-semibold"; msg.textContent = `${t("restored_item")} ${it.label || it.id}`;
      b.closest("tr").remove();
    } catch (e) { console.error(e); msg.className = "small mb-2 text-danger"; msg.textContent = `${t("err_generic")} (${e.code || e.message})`; b.disabled = false; }
  }));
}

// نسخة تلقائية يومية لكل أكاديمية شغالة لما المالك يفتح اللوحة (في الخلفية، واحدة ورا التانية)
async function autoBackups() {
  const line = document.getElementById("autoBk");
  // عدّ الطلاب النشطين لكل أكاديمية (أساس الفاتورة) من جهاز المالك
  line.textContent = t("counting_students");
  await OB.recordAll(tenants);
  for (const x of tenants.filter((y) => y.status === "active" && B.backupDue(y.lastBackupAt))) {
    try {
      line.textContent = `${t("auto_backup_running")} ${x.name}…`;
      if (await B.autoBackupIfNeeded(x.id, x.lastBackupAt, t("owner_label"))) await B.pruneBackups(x.id, { owner: true });
    } catch (e) { console.error("auto backup", x.name, e); }
  }
  line.textContent = "";
  loadTenants();
}

// ===== تصفير بيانات أكاديمية (التجريبية) قبل الشغل الحقيقي =====
// بيمسح: الطلاب والمحاضرين والكورسات والمجموعات والمحاضرات والاشتراكات والفلوس وسجل النشاط والأكواد،
// وبيصفّر أرصدة الخزن. بيفضل: الإعدادات والأقسام والموظفين والخزن وبنود المصروفات وحسابات المدير والموظفين.
// قبل التصفير بتتعمل نسخة احتياطية، فلو اتعمل بالغلط يترجّع من "النسخ الاحتياطية".
const WIPE = ["enrollments", "payments", "transactions", "paymentRequests", "paymentProofs", "sessions", "evaluations", "discipline", "content",
  "notifications", "groups", "courses", "students", "instructors", "auditLog", "counters"];

async function openWipe(tid, x) {
  openPanel(`<div class="card card-soft p-4 wipe-card">
    <h2 class="h5 fw-bold text-danger mb-2"><i class="bi bi-exclamation-octagon"></i> ${t("wipe_title")}: ${esc(x.name)}</h2>
    <p class="mb-2">${t("wipe_explain")}</p>
    <p class="small text-muted mb-3">${t("wipe_keeps")}</p>
    <div id="wipeCounts" class="wipe-counts mb-3"><div class="spinner-border spinner-border-sm"></div></div>
    <label class="form-label" for="wipeName">${t("wipe_type_name")} <b>${esc(x.name)}</b></label>
    <input id="wipeName" class="form-control mb-3" autocomplete="off">
    <div class="d-flex flex-wrap gap-2 align-items-center">
      <button type="button" class="btn btn-danger btn-wide" id="wipeGo" disabled><i class="bi bi-eraser"></i> ${t("wipe_go")}</button>
      <button type="button" class="btn btn-light btn-wide" id="wipeCancel">${t("cancel")}</button>
      <span id="wipeStatus" class="small" role="status"></span>
    </div></div>`);
  const coll = (c) => fs.collection(db, "tenants", tid, c);
  const portalUsers = fs.query(fs.collection(db, "users"), fs.where("tenantId", "==", tid), fs.where("type", "in", ["student", "instructor"]));
  const counts = await Promise.all([...WIPE.map((c) => fs.getCountFromServer(coll(c)).then((s) => s.data().count).catch(() => "?")),
    fs.getCountFromServer(portalUsers).then((s) => s.data().count).catch(() => "?")]);
  panel.querySelector("#wipeCounts").innerHTML = [...WIPE.map((c, i) => [t("wc_" + c), counts[i]]), [t("wc_portal_users"), counts[WIPE.length]]]
    .filter(([, n]) => n !== 0).map(([l, n]) => `<span>${esc(l)}: <b>${n}</b></span>`).join("") || `<span class="text-muted">${t("wipe_empty")}</span>`;
  const input = panel.querySelector("#wipeName"), go = panel.querySelector("#wipeGo"), status = panel.querySelector("#wipeStatus");
  input.addEventListener("input", () => { go.disabled = input.value.trim() !== x.name; });
  panel.querySelector("#wipeCancel").addEventListener("click", closePanel);
  go.addEventListener("click", async () => {
    go.disabled = true; input.disabled = true;
    const delAll = async (q) => {
      for (;;) {
        const snap = await fs.getDocs(fs.query(q, fs.limit(300)));
        if (snap.empty) return;
        const b = fs.writeBatch(db);
        snap.docs.forEach((d) => b.delete(d.ref));
        await b.commit();
      }
    };
    try {
      status.textContent = t("backing_up_before_wipe");
      await B.makeBackup(tid, { kind: "before_wipe", by: t("owner_label") });
      for (const c of WIPE) { status.textContent = `${t("wipe_progress")} ${t("wc_" + c)}…`; await delAll(coll(c)); }
      status.textContent = `${t("wipe_progress")} ${t("wc_portal_users")}…`;
      await delAll(portalUsers);
      status.textContent = t("wipe_balances");
      const bals = await fs.getDocs(coll("treasuryBalances"));
      if (!bals.empty) { const b = fs.writeBatch(db); bals.docs.forEach((d) => b.update(d.ref, { balance: 0 })); await b.commit(); }
      await fs.updateDoc(fs.doc(db, "tenants", tid), { dataResetAt: fs.serverTimestamp() });
      status.className = "small text-success fw-semibold";
      status.textContent = t("wipe_done");
      loadTenants();
    } catch (e) {
      console.error(e);
      status.className = "small text-danger";
      status.textContent = `${t("err_generic")} (${e.code || e.message})`;
      go.disabled = false; input.disabled = false;
    }
  });
}

// ===== أكاديمية جديدة (بالاشتراك) =====
const nPlan = document.getElementById("nPlan"), nStart = document.getElementById("nStart"), nEnd = document.getElementById("nEnd");
nStart.value = isoDay(new Date());
const syncNew = () => { nEnd.disabled = nPlan.value === "lifetime"; nEnd.value = nEnd.disabled ? "" : defaultEnd(nPlan.value, nStart.value); };
nPlan.addEventListener("change", syncNew);
nStart.addEventListener("change", syncNew);
syncNew();

document.getElementById("tenantForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = document.getElementById("createBtn");
  const name = document.getElementById("tName").value.trim();
  const adminName = document.getElementById("aName").value.trim();
  const adminEmail = document.getElementById("aEmail").value.trim().toLowerCase();
  const pass = document.getElementById("aPass").value;
  const plan = nPlan.value, s = nStart.value, e = plan === "lifetime" ? "" : nEnd.value;
  if (!name || !adminName || !adminEmail || pass.length < 6) { showAlert(t("err_generic"), "warning"); return; }
  if (!s || (plan !== "lifetime" && (!e || e < s))) { showAlert(t("err_sub_dates"), "warning"); return; }
  btn.disabled = true;
  try {
    const uid = await createAccount(adminEmail, pass);
    const tenantRef = fs.doc(fs.collection(db, "tenants"));
    const batch = fs.writeBatch(db);
    batch.set(tenantRef, { name, status: "active", adminUid: uid, adminEmail, plan, startDate: dayStart(s), endDate: e ? dayEnd(e) : null,
      planHistory: [{ plan, start: s, end: e, note: "", at: isoDay(new Date()) }], createdAt: fs.serverTimestamp() });
    batch.set(fs.doc(db, "users", uid), { tenantId: tenantRef.id, type: "admin", name: adminName, email: adminEmail, status: "active", createdAt: fs.serverTimestamp() });
    batch.set(fs.doc(db, "tenants", tenantRef.id, "settings", "general"), { name, lang: "ar", createdAt: fs.serverTimestamp() });
    await batch.commit();
    ev.target.reset(); nStart.value = isoDay(new Date()); syncNew();
    showAlert(t("created_ok"), "success");
    await loadTenants();
    showTab("academies");
  } catch (err) {
    console.error(err);
    showAlert(err.code === "auth/email-already-in-use" ? "الإيميل ده مستخدم قبل كده." : t("err_generic"));
  } finally {
    btn.disabled = false;
  }
});

await loadTenants();
OB.renderPlans(document.getElementById("plansBox"), panelApi);
autoBackups();
