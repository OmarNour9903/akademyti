// بوابة الطالب والمحاضر: كل واحد بيشوف بياناته بس، وفي حدود إعدادات الظهور اللي المدير حددها
import "./update-check.js?v=20261230190627";
import { auth, authMod, fs, DEMO } from "./firebase.js?v=20261230190627";
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261230190627";
import { requireSession, logout } from "./session.js?v=20261230190627";
import { setSession, col, ref, audit, userRef } from "./data.js?v=20261230190627";
import { esc, toast, openModal, UserError, autoTitles, safeUrl } from "./util.js?v=20261230190627";
import { statusBadge, infoGrid, fmtMoney } from "./crud.js?v=20261230190627";
import { enrollmentTotals, installmentsTable, today, instNos } from "./enroll.js?v=20261230190627";
import { loadAttPolicy, attStats, attBadge, pctText, gradeText, effectiveAttGrade, activeSuspension, disciplineTable, CT_ICON, openAttendance, normAtt, onlineBlock, linkBtn, effectiveLink, timeRange, waGroupBtn } from "./ops.js?v=20261230190627";
import { loadPayMethods, openPayOnline, studentRequestsHtml, reqBadge } from "./payreq.js?v=20261230190627";
import { loadVisibility } from "./visibility.js?v=20261230190627";
import { startBell } from "./bell.js?v=20261230190627";
import { loadBranches, branchesOn, branchName, branchOf, roomName } from "./branches.js?v=20261230190627";

autoTitles();

applyI18n();
const S = await requireSession(["student", "instructor"]);
setSession(S);
if (DEMO) import("./demo/bar.js?v=20261230190627").then((m) => m.mountDemoBar(S));
document.getElementById("tenantName").textContent = S.tenant.name;
document.getElementById("userName").textContent = S.profile.name;
document.getElementById("logoutBtn").addEventListener("click", logout);
document.getElementById("pwBtn").addEventListener("click", openPassword);
startBell(document.getElementById("bellBtn"));
const root = document.getElementById("portalRoot");
// الجداول بتتحول لكروت على الموبايل (نفس طريقة لوحة الإدارة)
function labelTables(scope) {
  scope.querySelectorAll("table.table:not(.no-stack)").forEach((tb) => {
    const heads = [...tb.querySelectorAll(":scope > thead th")].map((th) => th.textContent.trim());
    if (!heads.length) return;
    tb.classList.add("stackable");
    tb.querySelectorAll(":scope > tbody > tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.hasAttribute("data-label")) td.setAttribute("data-label", heads[i] || ""); }));
  });
}
new MutationObserver(() => labelTables(root)).observe(root, { childList: true, subtree: true });
document.getElementById("langBtn").addEventListener("click", () => { toggleLang(); start(); });

// قراية آمنة: لو القواعد منعت حاجة (الإعداد مقفول) بنكمل من غيرها
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
const safe = (p, fallback = []) => p.catch((e) => { console.warn(e.code || e); return fallback; });
const card = (title, body, icon = "") => `<div class="col-12"><div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3">${icon ? `<i class="bi ${icon} text-brand"></i> ` : ""}${t(title)}</h2>${body}</div></div>`;
const none = (k = "no_data") => `<p class="text-muted small mb-0">${t(k)}</p>`;

let V;
async function start() {
  root.innerHTML = `<div class="text-center text-muted py-5"><div class="spinner-border"></div></div>`;
  try {
    await loadBranches().catch(() => null);
    V = await loadVisibility();
    if (S.role === "student") await studentPortal();
    else await instructorPortal();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`;
  }
}

// ================= بوابة الطالب =================
// صفحتين: الرئيسية (بياناتي + كورساتي)، وصفحة لكل كورس فيها تفاصيله في تابات
let SD = null;
const courseTab = {};

async function studentPortal() {
  const v = V.student, sid = S.profile.refId;
  const q = (c, ...w) => fs.getDocs(fs.query(col(c), ...w));
  const [stuSnap, enrolls, discs, pays, sessions, evals, payReqs, payMethods] = await Promise.all([
    safe(fs.getDoc(ref("students", sid)), null),
    safe(q("enrollments", fs.where("studentId", "==", sid)).then(rows)),
    safe(q("discipline", fs.where("studentId", "==", sid)).then(rows)),
    v.finance ? safe(q("payments", fs.where("studentId", "==", sid)).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })))) : [],
    v.attendance ? safe(q("sessions", fs.where("studentIds", "array-contains", sid)).then(rows)) : [],
    v.evaluations ? safe(q("evaluations", fs.where("studentId", "==", sid)).then(rows)) : [],
    v.finance ? safe(q("paymentRequests", fs.where("studentId", "==", sid)).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0)))) : [],
    v.finance ? loadPayMethods() : []
  ]);
  const stu = stuSnap && stuSnap.exists() ? { id: stuSnap.id, ...stuSnap.data() } : { id: sid, name: S.profile.name, code: "" };
  // الطالب غيّر إيميل الدخول وأكده: نحدّث ملفه وحسابه، ويتسجل في سجل النشاط
  const authEmail = (S.user.email || "").toLowerCase();
  if (authEmail && stuSnap && stuSnap.exists() && authEmail !== (stu.email || "").toLowerCase()) {
    try {
      const old = stu.email || "";
      await fs.updateDoc(ref("students", sid), { email: authEmail, selfUpdatedAt: fs.serverTimestamp() });
      if ((S.profile.email || "").toLowerCase() !== authEmail) await fs.updateDoc(userRef(S.user.uid), { email: authEmail });
      await audit("update", "students", sid, `${stu.code} ${stu.name} — ${t("email_changed")}`, { email: old }, { email: authEmail });
      stu.email = authEmail;
    } catch (e) { console.error(e); }
  }
  const susp = activeSuspension(discs);
  const blocked = (r) => !!susp && (susp.restrictions || []).includes(r);

  // الفصل بمنع دخول البوابة: بيظهر سبب الفصل ومدته بس
  if (blocked("portal")) {
    root.innerHTML = `<div class="card card-soft p-4 p-md-5 text-center">
      <i class="bi bi-slash-circle fs-1 text-danger mb-2"></i>
      <h1 class="h5 fw-bold">${t("portal_suspended_title")}</h1>
      <p class="mb-1">${t("suspended_until")} <bdi class="fw-semibold">${esc(susp.endDate)}</bdi></p>
      <p class="text-muted mb-0">${t("reason")}: ${esc(susp.reason)}</p>
      <p class="small text-muted mt-3 mb-0">${t("portal_suspended_note")}</p></div>`;
    return;
  }
  if (v.attendance) await loadAttPolicy();
  const groups = {};
  await Promise.all([...new Set(enrolls.map((e) => e.groupId))].map(async (gid) => {
    const g = await safe(fs.getDoc(ref("groups", gid)), null);
    if (g && g.exists()) groups[gid] = { id: gid, ...g.data() };
  }));
  let content = [];
  if (v.content && !blocked("content")) {
    const lists = await Promise.all((stu.courseIds || []).map((cid) => safe(q("content", fs.where("courseId", "==", cid)).then(rows))));
    content = lists.flat().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }
  // النشط الأول، وبعده الباقي بالأحدث
  const order = { active: 0 };
  enrolls.sort((a, b) => (order[a.status] ?? 1) - (order[b.status] ?? 1) || ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0));
  SD = { v, stu, enrolls, discs, pays, sessions, evals, groups, content, susp, blocked, payReqs, payMethods };
  window.onhashchange = routeStudent;
  routeStudent();
}

function routeStudent() {
  const [name, id] = location.hash.slice(1).split("/");
  if (name === "course" && SD.enrolls.find((e) => e.id === id)) courseView(id);
  else homeView();
  window.scrollTo(0, 0);
}

// ملخص اشتراك: الحضور، الفلوس، القسط الجاي
function summaryOf(e) {
  const st = attStats(SD.sessions.filter((s) => s.courseId === e.courseId), SD.stu.id);
  const money = enrollmentTotals(e);
  const next = e.status === "active" ? (e.installments || []).find((i) => (i.paid || 0) < i.amount) : null;
  return { st, money, next };
}

function alertsHtml(only) {
  const { susp } = SD;
  const enrolls = only ? [only] : SD.enrolls;
  const od = enrolls.filter((e) => e.status === "active").reduce((a, e) => { const x = enrollmentTotals(e); a.n += x.overdueCount; a.amt += x.overdueAmount; return a; }, { n: 0, amt: 0 });
  const firstOd = !only && SD.v.finance ? enrolls.find((e) => e.status === "active" && enrollmentTotals(e).overdueCount) : null;
  return `${od.n ? `<div class="alert alert-danger d-flex flex-wrap gap-2 align-items-center"><i class="bi bi-exclamation-triangle-fill"></i><div class="flex-grow-1">${t("portal_overdue")} <b>${od.n}</b> — ${t("amount")}: <b>${fmtMoney(od.amt)}</b></div>
      ${firstOd ? `<a href="#course/${firstOd.id}" class="btn btn-sm btn-danger btn-wide" data-fin="${firstOd.id}"><i class="bi bi-wallet2"></i> ${t("view_and_pay")}</a>` : ""}</div>` : ""}
    ${susp ? `<div class="alert alert-warning d-flex gap-2 align-items-start"><i class="bi bi-slash-circle"></i><div>${t("suspended_until")} <bdi class="fw-semibold">${esc(susp.endDate)}</bdi> — ${esc(susp.reason)}${(susp.restrictions || []).length ? `<div class="small">${t("disc_blocked")}: ${susp.restrictions.map((r) => t("rs_" + r)).join("، ")}</div>` : ""}</div></div>` : ""}`;
}

// شريط التابات بيتحرك على الموبايل: التاب المفتوح لازم يبان
const showActiveTab = () => {
  const a = root.querySelector("[data-tab].active");
  const bar = a && a.closest("ul, nav, div");
  if (bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft += a.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - a.offsetWidth) / 2;
};

// مكان المحاضرة: الفرع والقاعة (لو الأكاديمية ليها فروع) + العنوان المكتوب
const placeText = (g) => [...new Set([branchesOn() ? branchName(branchOf(g)) : "", g.roomId ? roomName(g.roomId) : "", (g.location || "").trim()].filter(Boolean))].map(esc).join(" — ");

// ===== الرئيسية =====
function homeView() {
  const { v, stu, enrolls, discs } = SD;
  const editBtns = `<button type="button" class="btn btn-sm btn-outline-secondary btn-wide" id="editMe"><i class="bi bi-pencil-square"></i> ${t("edit_my_data")}</button>
    <button type="button" class="btn btn-sm btn-outline-secondary btn-wide" id="emailMe"><i class="bi bi-envelope"></i> ${t("change_email")}</button>`;
  const tile = (e) => {
    const { st, money, next } = summaryOf(e);
    return `<div class="col-md-6"><a href="#course/${e.id}" class="course-tile ${e.status !== "active" ? "is-muted" : ""}">
      <div class="d-flex align-items-start gap-2 mb-2">
        <div class="flex-grow-1 min-w-0"><div class="ct-title">${esc(e.courseName)}</div><bdi class="code-chip">${esc(e.groupCode)}</bdi></div>
        ${statusBadge(e.status)}
      </div>
      ${e.status === "active" ? `<div class="ct-stats">
        ${v.attendance ? `<div><span>${t("attendance_rate")}</span><b>${pctText(st.pct)}</b></div>` : ""}
        ${v.finance ? `<div><span>${t("left")}</span><b class="${money.remaining > 0 ? "text-danger" : "text-success"}">${fmtMoney(money.remaining)}</b></div>` : ""}
        ${v.finance && next ? `<div><span>${t(next.dueDate < todayISO() ? "overdue_installment" : "next_installment")}</span><b class="${next.dueDate < todayISO() ? "text-danger" : ""}"><bdi>${esc(next.dueDate)}</bdi></b></div>` : ""}
      </div>` : `<p class="small text-muted mb-0">${t(e.status === "cancelled" ? "portal_cancelled" : "st_" + e.status)}</p>`}
      ${SD.payReqs.some((r) => r.enrollmentId === e.id && r.status === "pending") ? `<div class="mb-2">${reqBadge("pending")}</div>` : ""}
      <span class="ct-go">${t("open_course")} <i class="bi bi-chevron-left"></i></span>
    </a></div>`;
  };
  root.innerHTML = `
    <div class="portal-head">
      <span class="avatar-lg">${esc((stu.name || "?").trim().charAt(0))}</span>
      <div class="min-w-0"><h1 class="h4 fw-bold mb-1">${esc(stu.name)}</h1>${stu.code ? `<bdi class="code-chip">${esc(stu.code)}</bdi>` : ""}</div>
      <button type="button" class="btn btn-brand ms-auto btn-wide" id="myQr"><i class="bi bi-qr-code"></i> ${t("my_qr")}</button>
    </div>
    ${alertsHtml()}
    <div class="row g-3">
      ${v.courses ? `<div class="col-12"><div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3"><i class="bi bi-journal-bookmark text-brand"></i> ${t("my_courses")} <span class="text-muted fw-normal">(${enrolls.length})</span></h2>
        ${enrolls.length ? `<div class="row g-3">${enrolls.map(tile).join("")}</div>` : none("no_enrollments")}</div></div>` : ""}
      <div class="col-12"><div class="card card-soft p-4">
        <div class="d-flex flex-wrap align-items-center gap-2 mb-3"><h2 class="h6 fw-bold mb-0"><i class="bi bi-person text-brand"></i> ${t("personal_data")}</h2><span class="ms-auto d-flex flex-wrap gap-2">${editBtns}</span></div>
        ${v.profile ? infoGrid([["code", `<span class="font-monospace">${esc(stu.code)}</span>`], ["phone", `<span dir="ltr">${esc(stu.phone)}</span>`], ["email", `<span dir="ltr">${esc(stu.email || S.user.email)}</span>`],
          ["birth_date", `<bdi>${esc(stu.birthDate)}</bdi>`], ["university", esc(stu.university)], ["faculty", esc(stu.faculty)], ["study_year", esc(stu.year)], ["address", esc(stu.address)]]) : ""}
      </div></div>
      ${v.discipline && discs.length ? card("discipline_log", disciplineTable(discs, () => {}, { withCourse: true }), "bi-exclamation-octagon") : ""}
    </div>`;
  root.querySelectorAll("[data-fin]").forEach((a) => a.addEventListener("click", () => { courseTab[a.dataset.fin] = "my_finance"; }));
  root.querySelector("#editMe").addEventListener("click", () => openEditMe(stu));
  root.querySelector("#myQr").addEventListener("click", () => showQr(stu));
  root.querySelector("#emailMe").addEventListener("click", () => openEmail(stu));
}

// كود الحضور: الطالب بيفتحه من موبايله والموظف أو المحاضر يصوّره
async function showQr(stu) {
  const body = openModal(t("my_qr"), `<div class="text-center py-4"><div class="spinner-border"></div></div>`, () => {}, { size: "md", submitLabel: t("close") });
  try {
    const qr = await import("./qr.js?v=20261230190627");
    body.innerHTML = `<div class="qr-card"><div class="qr-img">${await qr.qrSvg(qr.qrPayload(S.tenant.id, stu.id), 8)}</div>
      <div class="fw-bold fs-5 mt-2">${esc(stu.name)}</div><bdi class="code-chip">${esc(stu.code)}</bdi>
      <p class="small text-muted mt-3 mb-0">${t("my_qr_note")}</p></div>`;
  } catch (e) { body.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`; }
}

// ===== صفحة الكورس =====
function courseView(eid) {
  const { v, stu, sessions, evals, pays, content, discs, groups, blocked, payReqs, payMethods } = SD;
  const e = SD.enrolls.find((x) => x.id === eid);
  const canPayOnline = v.finance && e.status === "active" && enrollmentTotals(e).remaining > 0 && payMethods.some((m) => m.type !== "cash");
  const payBtn = canPayOnline ? `<button type="button" class="btn btn-brand pay-online-btn" data-pay-online><i class="bi bi-phone"></i> ${t("pay_online")}</button>` : "";
  const myReqs = payReqs.filter((r) => r.enrollmentId === e.id);
  const g = groups[e.groupId] || {};
  const { st, money, next } = summaryOf(e);
  const SE = sessions.filter((s) => s.courseId === e.courseId).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const ev = evals.find((x) => x.id === e.id);
  const D = discs.filter((d) => d.courseId === e.courseId);
  const CT = content.filter((x) => x.courseId === e.courseId && (!x.groupId || x.groupId === e.groupId));
  const tabs = [["overview", "bi-info-circle"]];
  if (v.attendance) tabs.push(["attendance", "bi-calendar-check"]);
  if (v.evaluations) tabs.push(["evaluations", "bi-star-half"]);
  if (v.finance) tabs.push(["my_finance", "bi-wallet2"]);
  if (v.content) tabs.push(["content", "bi-folder2-open"]);
  if (v.discipline && D.length) tabs.push(["discipline_log", "bi-exclamation-octagon"]);
  if (!tabs.find((x) => x[0] === courseTab[eid])) courseTab[eid] = "overview";
  const cur = courseTab[eid];
  const statTile = (label, value, cls = "") => `<div class="stat-tile"><span class="st-label">${t(label)}</span><span class="st-value ${cls}">${value}</span></div>`;
  let body = "";
  if (cur === "overview") {
    body = `<div class="stat-row mb-3">
        ${v.attendance ? statTile("attendance_rate", pctText(st.pct)) : ""}
        ${v.evaluations ? statTile("att_grade", gradeText(effectiveAttGrade(ev, st))) : ""}
        ${v.finance ? statTile("left", fmtMoney(money.remaining), money.remaining > 0 ? "text-danger" : "text-success") : ""}
        ${v.finance && next ? statTile(next.dueDate < todayISO() ? "overdue_installment" : "next_installment", `<bdi>${esc(next.dueDate)}</bdi> <span class="fs-6">${fmtMoney(r2(next.amount - (next.paid || 0)))}</span>`, next.dueDate < todayISO() ? "text-danger" : "") : ""}
      </div>
      ${e.status === "active" && v.schedule ? `${infoGrid([["schedule", esc(g.schedule)], ["start_date", `<bdi>${esc(g.startDate)}</bdi>`], ["end_date", `<bdi>${esc(g.endDate)}</bdi>`],
        ["mode", t("mode_" + (g.mode || "offline"))], g.mode === "online" ? null : ["location", placeText(g)], ["instructors", esc((g.instructorNames || []).join("، "))]])}${onlineBlock(g)}${waGroupBtn(g)}` : ""}
      ${e.status === "cancelled" ? `<p class="text-muted mb-0">${t("portal_cancelled")}</p>` : ""}
      ${payBtn ? `<div class="mt-3">${payBtn}</div>` : ""}`;
  } else if (cur === "attendance") {
    body = SE.length ? `<div class="att-summary mb-3">${["present", "late", "early", "absent"].map((a) => `<span>${attBadge(a)} <b>${st[a]}</b></span>`).join("")}${st.excused ? `<span>${t("of_them_excused")}: <b>${st.excused}</b></span>` : ""}<span>${t("attendance_rate")}: <b>${pctText(st.pct)}</b></span></div>
      <div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>#</th><th>${t("date")}</th><th>${t("topic")}</th><th>${t("status")}</th></tr></thead>
      <tbody>${SE.map((x) => `<tr><td class="text-muted">${esc(x.no || "")}</td><td dir="ltr" class="text-end text-nowrap">${esc(x.date)}</td><td>${esc(x.topic || "-")}</td><td>${attBadge((x.attendance || {})[stu.id])}</td></tr>`).join("")}</tbody></table></div>` : none("no_att_yet");
  } else if (cur === "evaluations") {
    body = ev || SE.length ? `<div class="stat-row mb-3">${statTile("att_grade", gradeText(effectiveAttGrade(ev, st)))}${statTile("part_grade", gradeText(ev ? ev.participationGrade : null))}</div>
      ${v.notes && ev && ev.notes ? `<h3 class="h6 fw-semibold">${t("eval_notes")}</h3><p class="pre-line mb-0">${esc(ev.notes)}</p>` : ""}` : none("no_evaluations");
  } else if (cur === "my_finance") {
    const PY = pays.filter((p) => p.enrollmentId === e.id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    body = (e.status === "cancelled"
      ? `<p class="mb-3">${t("portal_cancelled_fin")} ${t("collected")}: <b>${fmtMoney(money.paid)}</b>${e.refunded ? ` · ${t("refunded")}: <b>${fmtMoney(e.refunded)}</b>` : ""}</p>`
      : `${payBtn ? `<div class="mb-3">${payBtn}</div>` : ""}${installmentsTable(e)}`) + studentRequestsHtml(myReqs) +
      (PY.length ? `<h3 class="h6 fw-semibold mt-4 mb-2">${t("payments_history")}</h3><div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("code")}</th><th>${t("pay_date")}</th><th>${t("installment")}</th><th>${t("amount")}</th><th></th></tr></thead>
        <tbody>${PY.map((p) => `<tr><td class="font-monospace small">${esc(p.code)}</td><td dir="ltr" class="text-end">${esc(p.date)}</td><td>${instNos(p)}</td>
          <td class="fw-semibold"><span class="${p.reversedBy ? "text-decoration-line-through text-muted" : "text-success"}">${fmtMoney(p.amount)}</span>${p.reversedBy ? ` <span class="badge text-bg-light">${t("reversed")}</span>` : ""}</td>
          <td class="text-end">${p.requestId || p.proofId ? `<button type="button" class="btn btn-sm btn-outline-primary btn-wide" data-proofp="${p.id}"><i class="bi bi-image"></i> ${t("view_proof")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : "");
  } else if (cur === "content") {
    body = blocked("content") ? none("content_blocked") : CT.length ? `<ul class="content-list">${CT.map((x) => `<li><i class="bi ${CT_ICON[x.type] || "bi-link-45deg"} ct-icon"></i>
      <div class="flex-grow-1 min-w-0"><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener" class="fw-semibold">${esc(x.title)}</a><div class="small text-muted">${t("ct_" + x.type)} · <bdi>${esc(x.date)}</bdi></div></div></li>`).join("")}</ul>` : none("no_content");
  } else if (cur === "discipline_log") {
    body = disciplineTable(D, () => {}, { withCourse: false });
  }
  root.innerHTML = `
    <a href="#home" class="small text-decoration-none d-inline-flex align-items-center gap-1 mb-3"><i class="bi bi-arrow-right"></i> ${t("my_courses")}</a>
    <div class="card card-soft p-4 mb-3">
      <div class="d-flex flex-wrap align-items-center gap-2"><h1 class="h4 fw-bold mb-0">${esc(e.courseName)}</h1> ${statusBadge(e.status)}</div>
      <div class="small text-muted mt-1"><bdi class="code-chip">${esc(e.groupCode)}</bdi>${g.mode ? ` · ${t("mode_" + g.mode)}` : ""}${(g.instructorNames || []).length ? ` · ${esc(g.instructorNames.join("، "))}` : ""}</div>
    </div>
    ${alertsHtml(e)}
    <div class="course-filter mb-3" role="tablist" aria-label="${esc(e.courseName)}">
      ${tabs.map(([k, icon]) => `<button type="button" class="cf-btn ${k === cur ? "active" : ""}" role="tab" aria-selected="${k === cur}" data-tab="${k}"><i class="bi ${icon}"></i> ${t(k === "overview" ? "overview" : k)}</button>`).join("")}
    </div>
    <div class="card card-soft p-4">${body}</div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { courseTab[eid] = b.dataset.tab; courseView(eid); }));
  root.querySelectorAll("[data-proofp]").forEach((b) => b.addEventListener("click", () => import("./payreq.js?v=20261230190627").then((m) => m.proofOfPayment(pays.find((p) => p.id === b.dataset.proofp)))));
  showActiveTab();
  root.querySelectorAll("[data-pay-online]").forEach((b) => b.addEventListener("click", () => openPayOnline(e, stu, payMethods, () => { courseTab[eid] = "my_finance"; start(); })));
}
const r2 = (n) => Math.round(n * 100) / 100;
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ===== الطالب بيعدّل بياناته الشخصية (الاسم والكود في إيد الأكاديمية) =====
const SELF_FIELDS = [["phone", "phone", "tel"], ["birthDate", "birth_date", "date"], ["university", "university", "text"], ["faculty", "faculty", "text"], ["year", "study_year", "text"], ["address", "address", "text"]];
function openEditMe(stu) {
  const html = `<p class="small text-muted">${t("edit_my_data_note")}</p><div class="row g-3">${SELF_FIELDS.map(([k, l, type]) => `<div class="col-md-6">
    <label class="form-label" for="me_${k}">${t(l)}${k === "phone" ? ' <span class="text-danger">*</span>' : ""}</label>
    <input id="me_${k}" name="${k}" type="${type}" class="form-control" value="${esc(stu[k] || "")}" ${type === "tel" ? 'dir="ltr" inputmode="tel" autocomplete="tel"' : ""} ${k === "phone" ? "required" : ""}></div>`).join("")}</div>`;
  openModal(t("edit_my_data"), html, async (form) => {
    const after = {}, before = {};
    for (const [k] of SELF_FIELDS) {
      const v = form.elements[k].value.trim();
      if ((stu[k] || "") !== v) { after[k] = v; before[k] = stu[k] || ""; }
    }
    if (form.elements.phone.value.trim() === "") throw new UserError("required");
    if (!Object.keys(after).length) return;
    await fs.updateDoc(ref("students", stu.id), { ...after, selfUpdatedAt: fs.serverTimestamp() });
    await audit("update", "students", stu.id, `${stu.code} ${stu.name} — ${t("self_edit")}`, before, after);
    toast(t("saved"));
    start();
  }, { size: "md" });
}

// ===== تغيير إيميل الدخول: بيوصل إيميل تأكيد على الإيميل الجديد، والتغيير بيحصل بعد التأكيد =====
function openEmail(stu) {
  const html = `<p class="small text-muted">${t("change_email_note")}</p><div class="row g-3">
    <div class="col-12"><label class="form-label">${t("current_email")}</label><input class="form-control" dir="ltr" value="${esc(S.user.email)}" disabled></div>
    <div class="col-12"><label class="form-label" for="newEmail">${t("new_email")}</label><input id="newEmail" name="email" type="email" class="form-control" dir="ltr" autocomplete="email" required></div>
    <div class="col-12"><label class="form-label" for="emPw">${t("current_password")}</label><input id="emPw" name="pw" type="password" class="form-control" dir="ltr" autocomplete="current-password" required></div>
  </div>`;
  openModal(t("change_email"), html, async (form) => {
    const email = form.email.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("err_invalid_email");
    if (email === (S.user.email || "").toLowerCase()) throw new UserError("same_email");
    try {
      const user = auth.currentUser;
      await authMod.reauthenticateWithCredential(user, authMod.EmailAuthProvider.credential(user.email, form.pw.value));
      await authMod.verifyBeforeUpdateEmail(user, email);
    } catch (e) {
      console.error(e);
      const c = e.code || "";
      throw new UserError(["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(c) ? "wrong_current_password"
        : c === "auth/email-already-in-use" ? "err_email_used" : c === "auth/invalid-email" ? "err_invalid_email" : "err_generic");
    }
    await audit("update", "students", stu.id, `${stu.code} ${stu.name} — ${t("email_change_requested")}`, { email: S.user.email }, { email });
    toast(`${t("email_verify_sent")} ${email}`);
  }, { size: "md", submitLabel: t("send_verification") });
}

// ================= بوابة المحاضر =================
// صفحتين: الرئيسية (محاضرات النهارده + مجموعاتي + البروفايل + المستحقات)، وصفحة لكل مجموعة بتابات
let ID = null;
const groupTab = {};

async function instructorPortal() {
  const v = V.instructor, iid = S.profile.refId;
  const q = (c, ...w) => fs.getDocs(fs.query(col(c), ...w));
  const [instSnap, groups, sessions, payouts] = await Promise.all([
    safe(fs.getDoc(ref("instructors", iid)), null),
    safe(q("groups", fs.where("instructorIds", "array-contains", iid)).then(rows)),
    (v.attendance || v.schedule || v.dues || v.takeAttendance) ? safe(q("sessions", fs.where("instructorIds", "array-contains", iid)).then(rows)) : [],
    v.dues ? safe(q("transactions", fs.where("instructorId", "==", iid)).then((s) => s.docs.map((d) => d.data()).filter((x) => x.type === "expense" && !x.reversedBy))) : []
  ]);
  const inst = instSnap && instSnap.exists() ? { id: iid, ...instSnap.data() } : { id: iid, name: S.profile.name };
  const current = groups.filter((g) => ["open", "running"].includes(g.status)).sort((a, b) => (a.startDate || "").localeCompare(b.startDate || ""));
  const past = groups.filter((g) => !["open", "running"].includes(g.status));
  const rosters = {};
  if (v.students || v.takeAttendance) {
    await Promise.all(current.map(async (g) => {
      rosters[g.id] = await safe(q("enrollments", fs.where("groupId", "==", g.id), fs.where("status", "==", "active")).then((s) => rows(s).map((e) => ({ id: e.studentId, code: e.studentCode, name: e.studentName })).sort((a, b) => (a.code || "").localeCompare(b.code || ""))));
    }));
  }
  if (v.attendance) await loadAttPolicy();
  ID = { v, iid, inst, groups, current, past, sessions, payouts, rosters };
  window.onhashchange = routeInstructor;
  routeInstructor();
}

function routeInstructor() {
  const [name, id] = location.hash.slice(1).split("/");
  if (name === "group" && ID.current.find((g) => g.id === id)) groupView(id);
  else instHome();
  window.scrollTo(0, 0);
}

const sesOf = (gid) => ID.sessions.filter((s) => s.groupId === gid).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
const taken = (x) => Object.keys(x.attendance || {}).length > 0;
const attBtn = (x, g) => `<button type="button" class="btn btn-sm btn-wide ${taken(x) ? "btn-outline-success" : "btn-success"}" data-att="${x.id}" data-g="${g.id}"><i class="bi bi-person-check"></i> ${t(taken(x) ? "edit_attendance" : "take_attendance")}</button>`;
function bindAtt(scope) {
  scope.querySelectorAll("[data-att]").forEach((b) => b.addEventListener("click", () => {
    const g = ID.groups.find((x) => x.id === b.dataset.g), sess = ID.sessions.find((x) => x.id === b.dataset.att);
    openAttendance(sess, g, start, { roster: ID.rosters[g.id] || [] });
  }));
}

// ===== الرئيسية =====
function instHome() {
  const { v, inst, current, past, sessions, payouts, iid } = ID;
  const now = todayISO();
  const todays = sessions.filter((s) => s.date === now);
  const tile = (g) => {
    const ses = sesOf(g.id);
    const next = ses.find((s) => s.date >= now);
    const missing = ses.filter((s) => s.date <= now && !taken(s)).length;
    return `<div class="col-md-6"><a href="#group/${g.id}" class="course-tile">
      <div class="d-flex align-items-start gap-2 mb-2">
        <div class="flex-grow-1 min-w-0"><div class="ct-title">${esc(g.courseName)}</div><bdi class="code-chip">${esc(g.code)}</bdi> <span class="small text-muted">· ${t("mode_" + (g.mode || "offline"))}</span></div>
        ${statusBadge(g.status)}
      </div>
      <div class="ct-stats">
        ${v.students ? `<div><span>${t("students")}</span><b>${(ID.rosters[g.id] || []).length}</b></div>` : ""}
        ${v.attendance || v.schedule ? `<div><span>${t("sessions")}</span><b>${ses.length}</b></div>` : ""}
        ${v.schedule ? `<div><span>${t("next_session")}</span><b>${next ? `<bdi>${esc(next.date)}</bdi>${next.startTime ? `<small class="d-block fw-normal">${esc(timeRange(next))}</small>` : ""}` : "-"}</b></div>` : ""}
      </div>
      ${v.takeAttendance && missing ? `<div class="mb-2"><span class="badge text-bg-warning">${missing} ${t("sessions_without_att")}</span></div>` : ""}
      <span class="ct-go">${t("open_group")} <i class="bi bi-chevron-left"></i></span>
    </a></div>`;
  };
  const mine = sessions.filter((s) => s.instructorId === iid);
  const hours = Math.round(mine.reduce((a, s) => a + (Number(s.hours) || 0), 0) * 10) / 10;
  const paid = payouts.reduce((a, x) => a + x.amount, 0);
  root.innerHTML = `
    <div class="portal-head">
      <span class="avatar-lg">${esc((inst.name || "?").trim().charAt(0))}</span>
      <div class="min-w-0"><h1 class="h4 fw-bold mb-1">${esc(inst.name)}</h1>${inst.code ? `<bdi class="code-chip">${esc(inst.code)}</bdi>` : ""}${inst.specialty ? ` <span class="small text-muted">· ${esc(inst.specialty)}</span>` : ""}</div>
    </div>
    <div class="row g-3">
      ${todays.length && (v.attendance || v.schedule || v.takeAttendance) ? `<div class="col-12"><div class="card card-soft p-4 today-card">
        <h2 class="h6 fw-bold mb-3"><i class="bi bi-calendar-event text-brand"></i> ${t("today_sessions")}</h2>
        <ul class="list-unstyled mb-0 dash-list">${todays.map((x) => { const g = ID.groups.find((y) => y.id === x.groupId) || {}; return `<li>
          <bdi class="code-chip">${esc(x.groupCode)}</bdi><span class="flex-grow-1 min-w-0 text-truncate">${x.startTime ? `<b>${esc(timeRange(x))}</b> · ` : ""}${esc(x.courseName)}${x.topic ? ` — ${esc(x.topic)}` : ""}</span>
          ${linkBtn(effectiveLink(g, x.id))} ${v.takeAttendance ? attBtn(x, g) : ""}</li>`; }).join("")}</ul></div></div>` : ""}
      ${v.groups ? `<div class="col-12"><div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3"><i class="bi bi-collection text-brand"></i> ${t("current_groups")} <span class="text-muted fw-normal">(${current.length})</span></h2>
        ${current.length ? `<div class="row g-3">${current.map(tile).join("")}</div>` : none("no_current_groups")}</div></div>` : ""}
      ${v.profile ? card("profile", infoGrid([["code", `<span class="font-monospace">${esc(inst.code)}</span>`], ["specialty", esc(inst.specialty)], ["phone", `<span dir="ltr">${esc(inst.phone)}</span>`], ["email", `<span dir="ltr">${esc(inst.email || S.user.email)}</span>`], ["qualifications", esc(inst.qualifications)]]), "bi-person-badge") : ""}
      ${v.dues ? card("my_dues", `${infoGrid([["pay_type", inst.payType ? `${t("pay_" + inst.payType)} — ${inst.payType === "percentage" ? `${esc(inst.payAmount)}%` : fmtMoney(inst.payAmount)}` : ""], ["total_hours", hours], ["dues_paid", `<b class="text-success">${fmtMoney(paid)}</b>`]])}
        ${payouts.length ? `<div class="table-responsive mt-3"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("date")}</th><th>${t("reason")}</th><th>${t("amount")}</th></tr></thead>
          <tbody>${[...payouts].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((x) => `<tr><td dir="ltr" class="text-end">${esc(x.date)}</td><td class="small">${esc(x.reason)}</td><td class="fw-semibold text-success">${fmtMoney(x.amount)}</td></tr>`).join("")}</tbody></table></div>` : ""}
        <p class="small text-muted mt-3 mb-0">${t("dues_portal_note")}</p>`, "bi-cash-stack") : ""}
      ${v.groups && past.length ? `<div class="col-12"><details class="card card-soft p-4 past-box"><summary class="h6 fw-bold mb-0"><i class="bi bi-archive text-brand"></i> ${t("past_groups")} <span class="text-muted fw-normal">(${past.length})</span></summary>
        <div class="table-responsive mt-3"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("code")}</th><th>${t("course")}</th><th>${t("start_date")}</th><th>${t("end_date")}</th><th>${t("status")}</th></tr></thead>
        <tbody>${past.map((g) => `<tr><td><bdi class="code-chip">${esc(g.code)}</bdi></td><td>${esc(g.courseName)}</td><td dir="ltr" class="text-end">${esc(g.startDate || "-")}</td><td dir="ltr" class="text-end">${esc(g.endDate || "-")}</td><td>${statusBadge(g.status)}</td></tr>`).join("")}</tbody></table></div></details></div>` : ""}
    </div>`;
  bindAtt(root);
}

// ===== صفحة المجموعة =====
function groupView(gid) {
  const { v } = ID;
  const g = ID.current.find((x) => x.id === gid);
  const ses = sesOf(gid), roster = ID.rosters[gid] || [];
  const now = todayISO();
  const tabs = [["overview", "bi-info-circle"]];
  if (v.students) tabs.push(["group_students", "bi-people"]);
  if (v.attendance || v.takeAttendance || v.schedule) tabs.push(["sessions", "bi-calendar-check"]);
  if (!tabs.find((x) => x[0] === groupTab[gid])) groupTab[gid] = "overview";
  const cur = groupTab[gid];
  const statTile = (label, value) => `<div class="stat-tile"><span class="st-label">${t(label)}</span><span class="st-value">${value}</span></div>`;
  let body = "";
  if (cur === "overview") {
    const next = ses.find((s) => s.date >= now);
    const done = ses.filter((s) => taken(s));
    const avg = v.attendance && roster.length && done.length ? Math.round(roster.reduce((a, s) => a + (attStats(ses, s.id).pct || 0), 0) / roster.length) : null;
    body = `<div class="stat-row mb-3">
        ${v.students ? statTile("students", roster.length) : ""}
        ${statTile("sessions", ses.length)}
        ${v.attendance ? statTile("avg_attendance", pctText(avg)) : ""}
        ${v.schedule ? statTile("next_session", next ? `<bdi>${esc(next.date)}</bdi>${next.startTime ? `<span class="d-block fs-6 fw-normal">${esc(timeRange(next))}</span>` : ""}` : "-") : ""}
      </div>
      ${v.schedule ? infoGrid([["schedule", esc(g.schedule)], ["start_date", `<bdi>${esc(g.startDate)}</bdi>`], ["end_date", `<bdi>${esc(g.endDate)}</bdi>`],
        ["mode", t("mode_" + (g.mode || "offline"))], g.mode === "online" ? null : ["location", placeText(g)]]) + onlineBlock(g) : ""}${waGroupBtn(g)}`;
  } else if (cur === "group_students") {
    body = roster.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0">
      <thead><tr><th>${t("code")}</th><th>${t("full_name")}</th>${v.attendance ? `<th>${t("attendance_rate")}</th><th>${t("absences")}</th>` : ""}</tr></thead>
      <tbody>${roster.map((s) => { const st = attStats(ses, s.id); return `<tr><td class="font-monospace small">${esc(s.code)}</td><td>${esc(s.name)}</td>
        ${v.attendance ? `<td class="fw-semibold">${pctText(st.pct)}</td><td>${st.absent ? `<span class="text-danger">${st.absent}</span>` : "0"}</td>` : ""}</tr>`; }).join("")}</tbody></table></div>` : none("no_group_students");
  } else if (cur === "sessions") {
    body = ses.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0">
      <thead><tr><th>#</th><th>${t("date")}</th><th>${t("topic")}</th>${v.attendance ? `<th>${t("attendance")}</th>` : ""}<th></th></tr></thead>
      <tbody>${[...ses].reverse().map((x) => { const vals = Object.values(x.attendance || {}).map(normAtt); return `<tr>
        <td class="text-muted">${esc(x.no || "")}</td><td class="text-nowrap"><bdi>${esc(x.date)}</bdi>${x.startTime ? `<div class="small text-muted">${esc(timeRange(x))}</div>` : ""}</td><td>${esc(x.topic || "-")}</td>
        ${v.attendance ? `<td>${vals.length ? `${vals.filter((a) => a.s !== "absent").length} / ${vals.length}` : `<span class="badge text-bg-warning">${t("att_not_taken")}</span>`}</td>` : ""}
        <td class="text-end text-nowrap">${x.date >= now ? linkBtn(effectiveLink(g, x.id)) : ""} ${v.takeAttendance && x.date <= now ? attBtn(x, g) : ""}</td></tr>`; }).join("")}</tbody></table></div>` : none("no_sessions");
  }
  root.innerHTML = `
    <a href="#home" class="small text-decoration-none d-inline-flex align-items-center gap-1 mb-3"><i class="bi bi-arrow-right"></i> ${t("current_groups")}</a>
    <div class="card card-soft p-4 mb-3">
      <div class="d-flex flex-wrap align-items-center gap-2"><h1 class="h4 fw-bold mb-0">${esc(g.courseName)}</h1> ${statusBadge(g.status)}</div>
      <div class="small text-muted mt-1"><bdi class="code-chip">${esc(g.code)}</bdi> · ${t("mode_" + (g.mode || "offline"))}${g.schedule ? ` · ${esc(g.schedule)}` : ""}</div>
    </div>
    <div class="course-filter mb-3" role="tablist">
      ${tabs.map(([k, icon]) => `<button type="button" class="cf-btn ${k === cur ? "active" : ""}" role="tab" aria-selected="${k === cur}" data-tab="${k}"><i class="bi ${icon}"></i> ${t(k)}</button>`).join("")}
    </div>
    <div class="card card-soft p-4">${body}</div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { groupTab[gid] = b.dataset.tab; groupView(gid); }));
  showActiveTab();
  bindAtt(root);
}

// ===== تغيير الباسورد (المستخدم بيكتب الباسورد بنفسه) =====
function openPassword() {
  const html = `<div class="row g-3">
    <div class="col-12"><label class="form-label" for="pwOld">${t("current_password")}</label><input id="pwOld" name="old" type="password" class="form-control" autocomplete="current-password" required dir="ltr"></div>
    <div class="col-12"><label class="form-label" for="pwNew">${t("new_password")}</label><input id="pwNew" name="pw" type="password" class="form-control" autocomplete="new-password" minlength="6" required dir="ltr"><div class="form-text">${t("password_min")}</div></div>
    <div class="col-12"><label class="form-label" for="pwNew2">${t("confirm_password")}</label><input id="pwNew2" name="pw2" type="password" class="form-control" autocomplete="new-password" required dir="ltr"></div>
  </div>`;
  openModal(t("change_password"), html, async (form) => {
    const old = form.old.value, pw = form.pw.value;
    if (pw.length < 6) throw new UserError("password_min");
    if (pw !== form.pw2.value) throw new UserError("password_mismatch");
    try {
      const user = auth.currentUser;
      await authMod.reauthenticateWithCredential(user, authMod.EmailAuthProvider.credential(user.email, old));
      await authMod.updatePassword(user, pw);
    } catch (e) {
      console.error(e);
      throw new UserError(["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(e.code) ? "wrong_current_password" : "err_generic");
    }
    toast(t("password_changed"));
  }, { size: "md", submitLabel: t("change_password") });
}

start();
