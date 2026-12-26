// لوحة التحكم: كل كارت بيظهر حسب صلاحيات المستخدم
import { fs, db, DEMO } from "../firebase.js?v=20261226155821";
import { t } from "../i18n.js?v=20261226155821";
import { esc } from "../util.js?v=20261226155821";
import { col, ref, session } from "../data.js?v=20261226155821";
import { can, MODULES, label } from "../perms.js?v=20261226155821";
import { fmtMoney } from "../crud.js?v=20261226155821";
import { today, enrollmentTotals } from "../enroll.js?v=20261226155821";
import { loadBranches, branchesOn, inScope, activeBranchIds, enrollInScope } from "../branches.js?v=20261226155821";

const stat = (icon, cls, key, id, href = "") => `<div class="col-6 col-xl-3"><div class="card stat-card p-3 ${href ? "row-link" : ""}" ${href ? `data-href="${href}"` : ""}>
  <div class="stat-icon ${cls}"><i class="bi ${icon}"></i></div>
  <div class="text-muted small">${t(key)}</div><div class="stat-value" id="${id}">-</div></div></div>`;
const panel = (key, id, href = "", hrefLabel = "") => `<div class="col-lg-6"><div class="card card-soft p-4 h-100">
  <div class="d-flex align-items-center mb-3"><h2 class="h6 fw-bold mb-0">${t(key)}</h2>${href ? `<a href="${href}" class="small ms-auto text-decoration-none">${t(hrefLabel)}</a>` : ""}</div>
  <div id="${id}"><div class="spinner-border spinner-border-sm text-muted"></div></div></div></div>`;
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
const empty = (k = "no_data") => `<p class="text-muted small mb-0">${t(k)}</p>`;
async function count(q) { try { return (await fs.getCountFromServer(q)).data().count; } catch (e) { console.error(e); return "-"; } }

export async function render(root) {
  const S = session();
  const P = {
    students: can(S, "students"), enr: can(S, "enrollments"), courses: can(S, "courses"), groups: can(S, "groups"),
    sessions: can(S, "sessions"), reports: can(S, "reports"), audit: can(S, "auditLog")
  };
  const month = today().slice(0, 7);
  const cards = [];
  if (P.students) cards.push(stat("bi-people-fill", "c1", "total_trainees", "sTotal", "#students"));
  if (P.enr) cards.push(stat("bi-person-check-fill", "c2", "current_trainees", "sCurrent"));
  if (P.courses) cards.push(stat("bi-journal-check", "c3", "available_courses", "sCourses", "#courses"));
  if (P.enr) cards.push(stat("bi-exclamation-triangle-fill", "c4", "overdue_card", "sOverdue", "#finance"));
  if (can(S, "payments", "view")) cards.push(stat("bi-phone-fill", "c3", "pending_pay_requests", "sReq", "#finance/requests"));
  const money = P.reports ? [stat("bi-arrow-down-circle-fill", "c2", "month_income", "mIn", "#reports"), stat("bi-arrow-up-circle-fill", "c4", "month_expenses", "mOut", "#reports"), stat("bi-graph-up", "c1", "month_net", "mNet", "#reports")] : [];
  const panels = [];
  if (P.sessions) panels.push(panel("today_sessions", "pToday"));
  if (P.groups) panels.push(panel("open_groups", "pOpen", "#groups", "view_all"));
  if (P.audit) panels.push(panel("latest_activity", "pAudit", "#audit", "view_all"));
  const any = cards.length || money.length || panels.length;
  root.innerHTML = `<h1 class="h4 fw-bold mb-4">${t("dashboard")}</h1>
    <div id="startBox"></div>
    <div id="billBox"></div>
    ${any ? `<div class="row g-3">${cards.join("")}</div>
      ${money.length ? `<h2 class="h6 fw-bold text-muted mt-4 mb-3">${t("this_month")} <bdi>${month}</bdi></h2><div class="row g-3">${money.join("")}</div>` : ""}
      ${panels.length ? `<div class="row g-3 mt-1">${panels.join("")}</div>` : ""}` : `<div class="card card-soft p-4 text-muted">${t("welcome_no_stats")}</div>`}`;
  root.querySelectorAll("[data-href]").forEach((c) => c.addEventListener("click", () => { location.hash = c.dataset.href; }));
  const set = (id, v) => { const el = root.querySelector("#" + id); if (el) el.innerHTML = v; };
  if (S.role === "admin") startHere(root.querySelector("#startBox"));
  if (S.role === "admin" && !S.preview && !DEMO) billingCard(root.querySelector("#billBox"), S).catch((e) => console.error("billing card", e));

  // الفروع: لو الموظف (أو الفلتر) على فروع معيّنة، الأرقام بتتحسب عليها بس
  await loadBranches();
  const scoped = !!activeBranchIds();
  let gOk = null, tOk = null, gMap = {}, sMap = null;
  if (scoped) {
    const [gs, tn] = await Promise.all([fs.getDocs(col("groups")).catch(() => ({ docs: [] })), fs.getDocs(col("treasuryNames")).catch(() => ({ docs: [] }))]);
    gs.docs.forEach((d) => { gMap[d.id] = d.data(); });
    gOk = new Set(gs.docs.filter((d) => inScope(d.data(), { onlineFree: true })).map((d) => d.id));
    tOk = new Set(tn.docs.filter((d) => inScope(d.data())).map((d) => d.id));
  }
  const gIn = (gid) => !gOk || gOk.has(gid);
  if (S.role === "admin" && branchesOn()) cards.length && root.querySelector(".row.g-3")?.insertAdjacentHTML("beforeend", stat("bi-diagram-2", "c1", "branches", "sBranches", "#branches"));
  set("sBranches", (await loadBranches()).branches.length);
  if (can(S, "payments", "view")) (scoped
    ? fs.getDocs(fs.query(col("paymentRequests"), fs.where("status", "==", "pending"))).then((s) => s.docs.filter((d) => gIn(d.data().groupId)).length)
    : count(fs.query(col("paymentRequests"), fs.where("status", "==", "pending")))).then((n) => set("sReq", n ? `<span class="text-danger">${n}</span>` : n));
  if (P.students) (scoped
    ? fs.getDocs(fs.query(col("students"), fs.where("deleted", "==", false))).then((s) => s.docs.filter((d) => inScope(d.data())).length)
    : count(fs.query(col("students"), fs.where("deleted", "==", false)))).then((n) => set("sTotal", n));
  if (P.courses) count(fs.query(col("courses"), fs.where("status", "==", "available"), fs.where("deleted", "==", false))).then((n) => set("sCourses", n));
  if (P.enr) fs.getDocs(fs.query(col("enrollments"), fs.where("status", "==", "active"))).then(async (snap) => {
    // اشتراكات الأونلاين من غير فرع بتتحسب على الفرع الأساسي للطالب
    if (scoped && !sMap) sMap = Object.fromEntries((await fs.getDocs(col("students")).catch(() => ({ docs: [] }))).docs.map((d) => [d.id, d.data()]));
    const list = rows(snap).filter((e) => !scoped || enrollInScope(e, gMap[e.groupId], sMap[e.studentId]));
    set("sCurrent", new Set(list.map((e) => e.studentId)).size);
    let n = 0, amt = 0;
    list.forEach((e) => { const x = enrollmentTotals(e); n += x.overdueCount; amt += x.overdueAmount; });
    set("sOverdue", `${n} <span class="fs-6 text-danger">(${amt.toLocaleString("en-US")})</span>`);
  }).catch((e) => console.error(e));

  if (P.reports) {
    const from = `${month}-01`, to = `${month}-31`;
    const inRange = (x) => (x.date || "") >= from && (x.date || "") <= to;
    Promise.all([
      fs.getDocs(fs.query(col("payments"), fs.where("date", ">=", from), fs.where("date", "<=", to))),
      fs.getDocs(fs.query(col("transactions"), fs.where("date", ">=", from), fs.where("date", "<=", to)))
    ]).then(([ps, ts]) => {
      const income = ps.docs.map((d) => d.data()).filter((p) => !p.reversedBy && inRange(p) && gIn(p.groupId)).reduce((a, p) => a + p.amount, 0);
      const tx = ts.docs.map((d) => d.data()).filter((x) => !x.reversedBy && inRange(x) && (!tOk || tOk.has(x.treasuryId)));
      const refunds = tx.filter((x) => x.type === "refund" || x.type === "rentalRefund").reduce((a, x) => a + x.amount, 0);
      const expenses = tx.filter((x) => x.type === "expense").reduce((a, x) => a + x.amount, 0);
      const rentIn = tx.filter((x) => x.type === "rental" || x.type === "workspace").reduce((a, x) => a + x.amount, 0);
      set("mIn", fmtMoney(income + rentIn - refunds));
      set("mOut", fmtMoney(expenses));
      const net = income + rentIn - refunds - expenses;
      set("mNet", `<span class="${net < 0 ? "text-danger" : "text-success"}">${fmtMoney(net)}</span>`);
    }).catch((e) => { console.error(e); ["mIn", "mOut", "mNet"].forEach((id) => set(id, "-")); });
  }

  const loadToday = () => fs.getDocs(fs.query(col("sessions"), fs.where("date", "==", today()))).then(async (snap) => {
    const ops = await import("../ops.js?v=20261226155821");
    const list = rows(snap).filter((x) => gIn(x.groupId)).sort((a, b) => (a.startTime || "99").localeCompare(b.startTime || "99") || (a.groupCode || "").localeCompare(b.groupCode || ""));
    const canAtt = can(S, "sessions", "edit");
    set("pToday", list.length ? `<ul class="list-unstyled mb-0 dash-list">${list.map((x) => {
      const n = Object.keys(x.attendance || {}).length;
      return `<li><span class="today-time">${esc(x.startTime ? ops.fmtTime(x.startTime) : "—")}</span>
        <span class="flex-grow-1 min-w-0"><a href="#group/${x.groupId}" class="fw-semibold text-decoration-none">${esc(x.courseName)}</a> <bdi class="code-chip">${esc(x.groupCode)}</bdi>${x.instructorName ? `<div class="text-muted small text-truncate">${esc(x.instructorName)}${x.topic ? ` · ${esc(x.topic)}` : ""}</div>` : ""}</span>
        ${canAtt ? `<button type="button" class="btn btn-sm btn-wide ${n ? "btn-outline-success" : "btn-success"}" data-today-att="${x.id}"><i class="bi bi-person-check"></i> ${t(n ? "edit_attendance" : "take_attendance")}</button>`
          : (n ? `<span class="badge att-present">${t("att_taken")}</span>` : `<span class="badge text-bg-warning">${t("att_not_taken")}</span>`)}</li>`; }).join("")}</ul>` : empty("no_sessions_today"));
    root.querySelectorAll("[data-today-att]").forEach((b) => b.addEventListener("click", async () => {
      const sess = list.find((x) => x.id === b.dataset.todayAtt);
      const g = await fs.getDoc(ref("groups", sess.groupId));
      ops.openAttendance(sess, { id: g.id, ...g.data() }, loadToday);
    }));
  }).catch((e) => { console.error(e); set("pToday", empty()); });
  if (P.sessions) loadToday();

  if (P.groups) fs.getDocs(fs.query(col("groups"), fs.where("status", "==", "open"))).then((snap) => {
    const list = rows(snap).filter((g) => inScope(g, { onlineFree: true })).sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
    const seats = (g) => Math.max(0, (Number(g.capacity) || 0) - (Number(g.enrolledCount) || 0));
    set("pOpen", list.length ? `<ul class="list-unstyled mb-0 dash-list">${list.map((g) => `<li class="row-link" data-go="#group/${g.id}"><bdi class="code-chip">${esc(g.code)}</bdi>
      <span class="flex-grow-1 min-w-0 text-truncate">${esc(g.courseName)} <span class="text-muted small">· <bdi>${esc(g.startDate || "-")}</bdi> · ${t("mode_" + (g.mode || "offline"))}</span></span>
      <span class="fw-semibold ${seats(g) ? "text-success" : "text-danger"} text-nowrap">${seats(g)} ${t("seats_left")}</span></li>`).join("")}</ul>` : empty("no_open_groups"));
    bindGo(root.querySelector("#pOpen"));
  }).catch((e) => { console.error(e); set("pOpen", empty()); });

  if (P.audit) fs.getDocs(fs.query(col("auditLog"), fs.orderBy("at", "desc"), fs.limit(8))).then((snap) => {
    const ent = (e) => { const m = MODULES.find((x) => x.key === e); return m ? label(m) : t(e); };
    set("pAudit", snap.empty ? empty() : `<ul class="list-unstyled mb-0 dash-list">${snap.docs.map((d) => { const x = d.data();
      const at = x.at && x.at.toDate ? x.at.toDate().toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "";
      return `<li><span class="badge audit-${esc(x.action)}">${esc(t("a_" + x.action))}</span>
        <span class="flex-grow-1 min-w-0 text-truncate">${esc(ent(x.entity))}: ${esc(x.label)}</span>
        <span class="small text-muted text-nowrap">${esc(x.actorName)} · <bdi>${esc(at)}</bdi></span></li>`; }).join("")}</ul>`);
  }).catch((e) => { console.error(e); set("pAudit", empty()); });
}

function bindGo(box) {
  box?.querySelectorAll("[data-go]").forEach((li) => li.addEventListener("click", () => { location.hash = li.dataset.go; }));
}

// ===== ابدأ من هنا: خطوات تجهيز الأكاديمية (للمدير بس، وبتختفي لما تخلص أو لما يقفلها) =====
async function startHere(box) {
  const { ref } = await import("../data.js?v=20261226155821");
  const ob = await fs.getDoc(ref("settings", "onboarding")).catch(() => null);
  if (ob && ob.exists() && ob.data().hidden) return;
  const has = (q) => fs.getCountFromServer(fs.query(q, fs.limit(1))).then((s) => s.data().count > 0).catch(() => false);
  const pm = fs.getDoc(ref("settings", "paymentMethods")).then((d) => d.exists() && (d.data().list || []).length > 0).catch(() => false);
  const steps = [
    ["treasury", "#finance/treasuries", has(col("treasuries"))],
    ["courses", "#courses", has(col("courses"))],
    ["instructors", "#instructors", has(col("instructors"))],
    ["groups", "#groups", has(col("groups"))],
    ["sessions", "#groups", has(col("sessions"))],
    ["students", "#students", has(col("students"))],
    ["enroll", "#students", has(col("enrollments"))],
    ["pay_methods", "#settings", pm],
    ["employees", "#employees", has(col("employees"))]
  ];
  const done = await Promise.all(steps.map((s) => s[2]));
  const n = done.filter(Boolean).length;
  if (n === steps.length) return;
  box.innerHTML = `<div class="card card-soft p-4 mb-4 start-card">
    <div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h6 fw-bold mb-0"><i class="bi bi-flag text-brand"></i> ${t("start_here")}</h2>
      <span class="small text-muted">${n} / ${steps.length}</span>
      <button type="button" class="btn btn-sm btn-link text-muted ms-auto" id="hideStart">${t("hide_list")}</button></div>
    <progress class="start-progress mb-3" value="${n}" max="${steps.length}" aria-label="${t("start_here")}"></progress>
    <ol class="start-list">${steps.map(([k, href], i) => `<li class="${done[i] ? "done" : ""}">
      <i class="bi ${done[i] ? "bi-check-circle-fill" : "bi-circle"}" aria-hidden="true"></i>
      <span class="flex-grow-1"><span class="fw-semibold">${t("st_" + k)}</span><small class="d-block text-muted">${t("st_" + k + "_hint")}</small></span>
      ${done[i] ? `<span class="badge text-bg-success">${t("done")}</span>` : `<a href="${href}" class="btn btn-sm btn-brand btn-wide">${t("start")}</a>`}</li>`).join("")}</ol></div>`;
  box.querySelector("#hideStart").addEventListener("click", async () => {
    await fs.setDoc(ref("settings", "onboarding"), { hidden: true, at: fs.serverTimestamp() }).catch(() => {});
    box.innerHTML = "";
  });
}

// ===== اشتراك المنصة: كارت لمدير النظام بس =====
async function billingCard(box, S) {
  const OB = await import("../owner-billing.js?v=20261226155821");
  if (S.usagePromise) await S.usagePromise;
  const s = await OB.summary(S.tenant.id);
  const fmt = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
  const tm = s.term || s.last;
  const b = s.billing || {};
  if (s.trial && s.trial.active) {
    box.innerHTML = `<div class="card card-soft p-4 mb-4 bill-card">
      <div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h6 fw-bold mb-0"><i class="bi bi-receipt text-brand"></i> ${t("platform_subscription")}</h2>
        <span class="badge text-bg-info ms-auto">${t("trial_until").replace("{d}", fmt(s.trial.end))}</span></div>
      <p class="small text-muted mb-3">${t("trial_admin_note")}</p>
      <div class="row g-3"><div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("active_now")}</span><span class="st-value">${s.current}</span></div></div>
        <div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("cycle_peak")}</span><span class="st-value">${s.peak}</span></div></div></div>
    </div>`;
    return;
  }
  const lim = (n, max) => (max ? `${n} / ${max}${n > max ? ` <span class="badge text-bg-warning">${t("over_limit")}</span>` : ""}` : `${n} <span class="small text-muted">(${t("unlimited")})</span>`);
  box.innerHTML = `<div class="card card-soft p-4 mb-4 bill-card">
    <div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h6 fw-bold mb-0"><i class="bi bi-receipt text-brand"></i> ${t("platform_subscription")}</h2>
      <span class="badge text-bg-light ms-auto">${s.v2 ? `${esc(b.planName || "")} · ${t("dur_" + (tm.origMonths || tm.months))}` : t("billing_free")}</span></div>
    <p class="small text-muted mb-3">${t("billing_explain2")}</p>
    <div class="row g-3 mb-3">
      ${s.v2 ? `<div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("current_term")}</span><span class="st-value fs-6" dir="ltr">${fmt(tm.start)} → ${fmt(tm.end)}</span>
        <span class="small text-muted">${t("prepaid")}: ${fmtMoney(tm.base * (tm.origMonths || tm.months))}</span></div></div>` : ""}
      <div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("active_now")}</span><span class="st-value">${s.current}</span></div></div>
      <div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("cycle_peak")}</span><span class="st-value">${s.peak}</span>
        <span class="small text-muted" dir="ltr">${fmt(s.cyc.start)} → ${fmt(s.cyc.end)}</span></div></div>
      ${s.amount ? `<div class="col-6 col-lg-3"><div class="stat-tile"><span class="st-label">${t("extra_this_month")}</span><span class="st-value">${fmtMoney(s.amount.overage)}</span>
        <span class="small text-muted">${s.amount.over ? `${s.amount.over} × ${fmtMoney(tm.perStudent)}${s.amount.capped ? ` · ${t("cap_reached")}` : ""}` : t("no_extra")}</span></div></div>` : ""}
    </div>
    ${s.v2 ? `<p class="small mb-2">${t("included_students")}: <b>${tm.included || 0}</b> · ${t("extra_student")}: ${fmtMoney(tm.perStudent)} · ${t("monthly_cap")}: ${tm.cap ? fmtMoney(tm.cap) : t("unlimited")}
        · ${t("max_branches")}: ${lim(s.branches, b.maxBranches)}</p>
      ${s.credit ? `<div class="alert alert-success py-2 small">${t("credit_note").replace("{n}", fmtMoney(s.credit))}</div>` : ""}
      ${s.termEnding || s.termEnded ? `<div class="alert alert-warning py-2 small">${t(s.termEnded ? "term_ended_admin" : "term_ending_admin")}</div>` : ""}
      ${s.overStudents || s.overBranches ? `<div class="alert alert-warning py-2 small">${t("over_limit_hint")}</div>` : ""}
      <h3 class="h6 fw-bold mb-2">${t("invoices")}</h3>${OB.invoiceTable(s.invoices)}` : ""}
  </div>`;
}
