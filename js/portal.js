// بوابة الطالب والمحاضر: كل واحد بيشوف بياناته بس، وفي حدود إعدادات الظهور اللي المدير حددها
import "./update-check.js?v=20261129154501";
import { auth, authMod, fs } from "./firebase.js?v=20261129154501";
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261129154501";
import { requireSession, logout } from "./session.js?v=20261129154501";
import { setSession, col, ref, audit, userRef } from "./data.js?v=20261129154501";
import { esc, toast, openModal, UserError } from "./util.js?v=20261129154501";
import { statusBadge, infoGrid, fmtMoney } from "./crud.js?v=20261129154501";
import { enrollmentTotals, installmentsTable, today } from "./enroll.js?v=20261129154501";
import { loadAttPolicy, attStats, attBadge, pctText, gradeText, effectiveAttGrade, activeSuspension, disciplineTable, CT_ICON, openAttendance, normAtt, onlineBlock, linkBtn, effectiveLink } from "./ops.js?v=20261129154501";
import { loadVisibility } from "./visibility.js?v=20261129154501";

applyI18n();
const S = await requireSession(["student", "instructor"]);
setSession(S);
document.getElementById("tenantName").textContent = S.tenant.name;
document.getElementById("userName").textContent = S.profile.name;
document.getElementById("logoutBtn").addEventListener("click", logout);
document.getElementById("pwBtn").addEventListener("click", openPassword);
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
    V = await loadVisibility();
    if (S.role === "student") await studentPortal();
    else await instructorPortal();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`;
  }
}

// ================= بوابة الطالب =================
const studentFilter = { c: "" };
async function studentPortal() {
  const v = V.student, sid = S.profile.refId;
  const q = (c, ...w) => fs.getDocs(fs.query(col(c), ...w));
  const [stuSnap, enrolls, discs, pays, sessions, evals] = await Promise.all([
    safe(fs.getDoc(ref("students", sid)), null),
    safe(q("enrollments", fs.where("studentId", "==", sid)).then(rows)),
    safe(q("discipline", fs.where("studentId", "==", sid)).then(rows)),
    v.finance ? safe(q("payments", fs.where("studentId", "==", sid)).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })))) : [],
    v.attendance ? safe(q("sessions", fs.where("studentIds", "array-contains", sid)).then(rows)) : [],
    v.evaluations ? safe(q("evaluations", fs.where("studentId", "==", sid)).then(rows)) : []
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
  const active = enrolls.filter((e) => e.status === "active");
  const groups = {};
  if (v.courses && v.schedule) {
    await Promise.all([...new Set(enrolls.map((e) => e.groupId))].map(async (gid) => {
      const g = await safe(fs.getDoc(ref("groups", gid)), null);
      if (g && g.exists()) groups[gid] = { id: gid, ...g.data() };
    }));
  }
  let content = [];
  if (v.content && !blocked("content")) {
    const myGroups = new Set(active.map((e) => e.groupId));
    const lists = await Promise.all((stu.courseIds || []).map((cid) => safe(q("content", fs.where("courseId", "==", cid)).then(rows))));
    content = lists.flat().filter((x) => !x.groupId || myGroups.has(x.groupId)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }

  const courses = [];
  enrolls.forEach((e) => { if (!courses.find((c) => c.id === e.courseId)) courses.push({ id: e.courseId, name: e.courseName }); });
  if (studentFilter.c && !courses.find((c) => c.id === studentFilter.c)) studentFilter.c = "";
  const overdue = active.reduce((a, e) => { const x = enrollmentTotals(e); a.n += x.overdueCount; a.amt += x.overdueAmount; return a; }, { n: 0, amt: 0 });

  root.innerHTML = `
    <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
      ${stu.code ? `<span class="badge text-bg-dark font-monospace fs-6">${esc(stu.code)}</span>` : ""}
      <h1 class="h4 fw-bold mb-0">${esc(stu.name)}</h1>
      <span class="ms-auto d-flex gap-2">
        <button type="button" class="btn btn-sm btn-outline-secondary btn-wide" id="editMe"><i class="bi bi-pencil-square"></i> ${t("edit_my_data")}</button>
        <button type="button" class="btn btn-sm btn-outline-secondary btn-wide" id="emailMe"><i class="bi bi-envelope"></i> ${t("change_email")}</button>
      </span>
    </div>
    ${overdue.n ? `<div class="alert alert-danger d-flex gap-2 align-items-start"><i class="bi bi-exclamation-triangle-fill"></i><div>${t("portal_overdue")} <b>${overdue.n}</b> — ${t("amount")}: <b>${fmtMoney(overdue.amt)}</b></div></div>` : ""}
    ${susp ? `<div class="alert alert-warning d-flex gap-2 align-items-start"><i class="bi bi-slash-circle"></i><div>${t("suspended_until")} <bdi class="fw-semibold">${esc(susp.endDate)}</bdi> — ${esc(susp.reason)}${(susp.restrictions || []).length ? `<div class="small">${t("disc_blocked")}: ${susp.restrictions.map((r) => t("rs_" + r)).join("، ")}</div>` : ""}</div></div>` : ""}
    <div class="row g-3">
      ${courses.length > 1 ? `<div class="col-12"><div class="course-filter" role="tablist" aria-label="${t("filter_by_course")}"><span class="cf-label">${t("filter_by_course")}</span>
        <button type="button" class="cf-btn" data-course="">${t("all_courses")}</button>${courses.map((c) => `<button type="button" class="cf-btn" data-course="${esc(c.id)}">${esc(c.name)}</button>`).join("")}</div></div>` : ""}
      <div id="pBody" class="col-12"><div class="row g-3" id="pRows"></div></div>
    </div>`;

  const draw = () => {
    const cid = studentFilter.c;
    root.querySelectorAll(".cf-btn").forEach((b) => { const on = b.dataset.course === cid; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
    const pick = (l) => (cid ? l.filter((x) => x.courseId === cid) : l);
    const E = pick(enrolls), SE = pick(sessions), PY = pick(pays), CT = pick(content), D = pick(discs);
    const out = [];
    if (v.profile && !cid) out.push(card("personal_data", infoGrid([["code", `<span class="font-monospace">${esc(stu.code)}</span>`], ["phone", `<span dir="ltr">${esc(stu.phone)}</span>`], ["email", `<span dir="ltr">${esc(stu.email || S.user.email)}</span>`],
      ["university", esc(stu.university)], ["faculty", esc(stu.faculty)], ["study_year", esc(stu.year)]]), "bi-person"));
    if (v.courses) out.push(card("my_courses", E.length ? E.map((e) => {
      const g = groups[e.groupId];
      return `<div class="enroll-card mb-2"><div class="d-flex flex-wrap align-items-center gap-2"><bdi class="code-chip">${esc(e.groupCode)}</bdi> <span class="fw-semibold">${esc(e.courseName)}</span> ${statusBadge(e.status)}</div>
        ${e.status === "cancelled" ? `<p class="small text-muted mt-2 mb-0">${t("portal_cancelled")}</p>` : ""}
        ${g && e.status !== "cancelled" ? `<div class="mt-2">${infoGrid([["schedule", esc(g.schedule)], ["start_date", `<bdi>${esc(g.startDate)}</bdi>`], ["end_date", `<bdi>${esc(g.endDate)}</bdi>`], ["mode", t("mode_" + (g.mode || "offline"))],
          g.mode === "online" ? null : ["location", esc(g.location)]])}
          ${e.status === "active" ? onlineBlock(g) : ""}</div>` : ""}
      </div>`; }).join("") : none("no_enrollments"), "bi-journal-bookmark"));
    if (v.attendance) {
      const st = attStats(SE, stu.id);
      out.push(card("attendance", SE.length ? `<div class="att-summary mb-3">${["present", "late", "early", "absent"].map((a) => `<span>${attBadge(a)} <b>${st[a]}</b></span>`).join("")}${st.excused ? `<span>${t("of_them_excused")}: <b>${st.excused}</b></span>` : ""}<span>${t("attendance_rate")}: <b>${pctText(st.pct)}</b></span></div>
        <div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("date")}</th><th>${t("course")}</th><th>${t("topic")}</th><th>${t("status")}</th></tr></thead>
        <tbody>${[...SE].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((x) => `<tr><td dir="ltr" class="text-end text-nowrap">${esc(x.date)}</td><td class="small">${esc(x.courseName)}</td><td>${esc(x.topic || "-")}</td><td>${attBadge((x.attendance || {})[stu.id])}</td></tr>`).join("")}</tbody></table></div>` : none("no_att_yet"), "bi-calendar-check"));
    }
    if (v.evaluations) {
      const ev = E.filter((e) => evals.find((x) => x.id === e.id) || (v.attendance && SE.some((s) => s.courseId === e.courseId)));
      out.push(card("evaluations", ev.length ? ev.map((e) => {
        const x = evals.find((y) => y.id === e.id), st = attStats(sessions.filter((s) => s.courseId === e.courseId), stu.id);
        return `<div class="eval-card"><div class="fw-semibold mb-1">${esc(e.courseName)} <bdi class="code-chip">${esc(e.groupCode)}</bdi></div>
          <div class="small">${t("att_grade")}: ${gradeText(effectiveAttGrade(x, st))} · ${t("part_grade")}: ${gradeText(x ? x.participationGrade : null)}</div>
          ${v.notes && x && x.notes ? `<div class="small pre-line mt-1">${t("eval_notes")}: ${esc(x.notes)}</div>` : ""}</div>`;
      }).join("") : none("no_evaluations"), "bi-star-half"));
    }
    if (v.finance) {
      const tot = E.reduce((a, e) => { const x = enrollmentTotals(e); a.total += x.total; a.paid += x.paid; a.rem += x.remaining; return a; }, { total: 0, paid: 0, rem: 0 });
      out.push(card("my_finance", E.length ? E.map((e) => `<div class="enroll-card"><div class="fw-semibold mb-2">${esc(e.courseName)} <bdi class="code-chip">${esc(e.groupCode)}</bdi> ${statusBadge(e.status)}</div>${e.status === "cancelled"
        ? `<p class="small mb-0">${t("portal_cancelled_fin")} ${t("collected")}: <b>${fmtMoney(enrollmentTotals(e).paid)}</b>${e.refunded ? ` · ${t("refunded")}: <b>${fmtMoney(e.refunded)}</b>` : ""}</p>`
        : installmentsTable(e)}</div>`).join("") +
        `<div class="totals-bar grand"><span>${t("grand_required")}: <b>${fmtMoney(tot.total)}</b></span><span>${t("grand_collected")}: <b class="text-success">${fmtMoney(tot.paid)}</b></span><span>${t("grand_remaining")}: <b class="${tot.rem > 0 ? "text-danger" : ""}">${fmtMoney(tot.rem)}</b></span></div>` +
        (PY.length ? `<h3 class="h6 fw-semibold mt-4 mb-2">${t("payments_history")}</h3><div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("code")}</th><th>${t("pay_date")}</th><th>${t("course")}</th><th>${t("installment")}</th><th>${t("amount")}</th></tr></thead>
          <tbody>${PY.sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((p) => `<tr><td class="font-monospace small">${esc(p.code)}</td><td dir="ltr" class="text-end">${esc(p.date)}</td><td class="small">${esc(p.courseName || p.groupCode)}</td><td>#${esc(p.installmentNo)}</td>
            <td class="fw-semibold"><span class="${p.reversedBy ? "text-decoration-line-through text-muted" : "text-success"}">${fmtMoney(p.amount)}</span>${p.reversedBy ? ` <span class="badge text-bg-light">${t("reversed")}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>` : "")
        : none("no_enrollments"), "bi-wallet2"));
    }
    if (v.content) {
      out.push(card("content", blocked("content") ? none("content_blocked") : CT.length ? `<ul class="content-list">${CT.map((x) => `<li><i class="bi ${CT_ICON[x.type] || "bi-link-45deg"} ct-icon"></i>
        <div class="flex-grow-1 min-w-0"><a href="${esc(x.url)}" target="_blank" rel="noopener" class="fw-semibold">${esc(x.title)}</a><div class="small text-muted">${t("ct_" + x.type)} · ${esc(x.courseName)} · <bdi>${esc(x.date)}</bdi></div></div></li>`).join("")}</ul>` : none("no_content"), "bi-folder2-open"));
    }
    if (v.discipline) out.push(card("discipline_log", disciplineTable(D, () => {}, { withCourse: !cid }), "bi-exclamation-octagon"));
    root.querySelector("#pRows").innerHTML = out.join("") || card("portal", none("portal_nothing"));
  };
  root.querySelectorAll(".cf-btn").forEach((b) => b.addEventListener("click", () => { studentFilter.c = b.dataset.course; draw(); }));
  root.querySelector("#editMe").addEventListener("click", () => openEditMe(stu));
  root.querySelector("#emailMe").addEventListener("click", () => openEmail(stu));
  draw();
}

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
async function instructorPortal() {
  const v = V.instructor, iid = S.profile.refId;
  const q = (c, ...w) => fs.getDocs(fs.query(col(c), ...w));
  const [instSnap, groups, sessions, payouts] = await Promise.all([
    safe(fs.getDoc(ref("instructors", iid)), null),
    safe(q("groups", fs.where("instructorIds", "array-contains", iid)).then(rows)),
    (v.attendance || v.schedule || v.dues) ? safe(q("sessions", fs.where("instructorIds", "array-contains", iid)).then(rows)) : [],
    v.dues ? safe(q("transactions", fs.where("instructorId", "==", iid)).then((s) => s.docs.map((d) => d.data()).filter((x) => x.type === "expense" && !x.reversedBy))) : []
  ]);
  const inst = instSnap && instSnap.exists() ? { id: iid, ...instSnap.data() } : { id: iid, name: S.profile.name };
  const current = groups.filter((g) => ["open", "running"].includes(g.status));
  const past = groups.filter((g) => !["open", "running"].includes(g.status));
  const rosters = {};
  if (v.students || v.takeAttendance) {
    await Promise.all(current.map(async (g) => {
      rosters[g.id] = await safe(q("enrollments", fs.where("groupId", "==", g.id), fs.where("status", "==", "active")).then((s) => rows(s).map((e) => ({ id: e.studentId, code: e.studentCode, name: e.studentName }))));
    }));
  }
  if (v.attendance) await loadAttPolicy();
  const now = new Date(), todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const byGroup = (gid) => sessions.filter((s) => s.groupId === gid).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const out = [];
  if (v.profile) out.push(card("profile", infoGrid([["code", `<span class="font-monospace">${esc(inst.code)}</span>`], ["specialty", esc(inst.specialty)], ["phone", `<span dir="ltr">${esc(inst.phone)}</span>`], ["email", `<span dir="ltr">${esc(inst.email || S.user.email)}</span>`], ["qualifications", esc(inst.qualifications)]]), "bi-person-badge"));
  if (v.groups) {
    out.push(card("current_groups", current.length ? current.map((g) => {
      const ses = byGroup(g.id), roster = rosters[g.id] || [];
      return `<div class="enroll-card">
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2"><bdi class="code-chip">${esc(g.code)}</bdi> <span class="fw-semibold">${esc(g.courseName)}</span> ${statusBadge(g.status)}</div>
        ${v.schedule ? infoGrid([["schedule", esc(g.schedule)], ["start_date", `<bdi>${esc(g.startDate)}</bdi>`], ["end_date", `<bdi>${esc(g.endDate)}</bdi>`], ["mode", t("mode_" + (g.mode || "offline"))], g.mode === "online" ? null : ["location", esc(g.location)]]) +
          onlineBlock(g) : ""}
        ${v.students ? `<h3 class="h6 fw-semibold mt-3 mb-2">${t("group_students")} <span class="text-muted small">(${roster.length})</span></h3>${roster.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0">
          <thead><tr><th>${t("code")}</th><th>${t("full_name")}</th>${v.attendance ? `<th>${t("attendance_rate")}</th>` : ""}</tr></thead>
          <tbody>${roster.map((s) => `<tr><td class="font-monospace small">${esc(s.code)}</td><td>${esc(s.name)}</td>${v.attendance ? `<td>${pctText(attStats(ses, s.id).pct)}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : none("no_group_students")}` : ""}
        ${v.attendance ? `<h3 class="h6 fw-semibold mt-3 mb-2">${t("sessions")}</h3>${ses.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0">
          <thead><tr><th>#</th><th>${t("date")}</th><th>${t("topic")}</th><th>${t("attendance")}</th><th></th></tr></thead>
          <tbody>${ses.map((x) => { const vals = Object.values(x.attendance || {}).map(normAtt); return `<tr><td class="text-muted">${esc(x.no || "")}</td><td dir="ltr" class="text-end text-nowrap">${esc(x.date)}</td><td>${esc(x.topic || "-")} ${x.date >= todayStr ? linkBtn(effectiveLink(g, x.id)) : ""}</td>
            <td>${vals.length ? `${vals.filter((a) => a.s !== "absent").length} / ${vals.length}` : `<span class="badge text-bg-warning">${t("att_not_taken")}</span>`}</td>
            <td class="text-end">${v.takeAttendance ? `<button class="btn btn-sm btn-wide btn-success" data-att="${x.id}" data-g="${g.id}"><i class="bi bi-person-check"></i> ${t(vals.length ? "edit_attendance" : "take_attendance")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>` : none("no_sessions")}` : ""}
      </div>`; }).join("") : none("no_current_groups"), "bi-collection"));
    if (past.length) out.push(card("past_groups", `<div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("code")}</th><th>${t("course")}</th><th>${t("start_date")}</th><th>${t("end_date")}</th><th>${t("status")}</th></tr></thead>
      <tbody>${past.map((g) => `<tr><td><bdi class="code-chip">${esc(g.code)}</bdi></td><td>${esc(g.courseName)}</td><td dir="ltr" class="text-end">${esc(g.startDate || "-")}</td><td dir="ltr" class="text-end">${esc(g.endDate || "-")}</td><td>${statusBadge(g.status)}</td></tr>`).join("")}</tbody></table></div>`, "bi-archive"));
  }
  if (v.dues) {
    const mine = sessions.filter((s) => s.instructorId === iid);
    const hours = Math.round(mine.reduce((a, s) => a + (Number(s.hours) || 0), 0) * 10) / 10;
    const paid = payouts.reduce((a, x) => a + x.amount, 0);
    const scheme = inst.payType ? "pay_" + inst.payType : "";
    out.push(card("my_dues", `${infoGrid([["pay_type", scheme ? `${t(scheme)} — ${inst.payType === "percentage" ? `${esc(inst.payAmount)}%` : fmtMoney(inst.payAmount)}` : ""], ["total_hours", hours], ["dues_paid", `<b class="text-success">${fmtMoney(paid)}</b>`]])}
      ${payouts.length ? `<div class="table-responsive mt-3"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("date")}</th><th>${t("reason")}</th><th>${t("amount")}</th></tr></thead>
        <tbody>${payouts.sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((x) => `<tr><td dir="ltr" class="text-end">${esc(x.date)}</td><td class="small">${esc(x.reason)}</td><td class="fw-semibold text-success">${fmtMoney(x.amount)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="small text-muted mt-3 mb-0">${t("dues_portal_note")}</p>`, "bi-cash-stack"));
  }
  root.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2 mb-3">${inst.code ? `<span class="badge text-bg-dark font-monospace fs-6">${esc(inst.code)}</span>` : ""}<h1 class="h4 fw-bold mb-0">${esc(inst.name)}</h1></div>
    <div class="row g-3">${out.join("") || card("portal", none("portal_nothing"))}</div>`;
  root.querySelectorAll("[data-att]").forEach((b) => b.addEventListener("click", () => {
    const g = groups.find((x) => x.id === b.dataset.g), sess = sessions.find((x) => x.id === b.dataset.att);
    openAttendance(sess, g, start, { roster: rosters[g.id] || [] });
  }));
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
