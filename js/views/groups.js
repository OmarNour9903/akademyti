import { fs } from "../firebase.js?v=20261226155821";
import { t } from "../i18n.js?v=20261226155821";
import { esc, UserError } from "../util.js?v=20261226155821";
import { col, session, nextNumber, codeFormat } from "../data.js?v=20261226155821";
import { can, hasSpecial } from "../perms.js?v=20261226155821";
import { crudView, statusBadge, infoGrid, getOne, fmtMoney } from "../crud.js?v=20261226155821";
import { linkBtn, linkEditBtn, waGroupBtn } from "../ops.js?v=20261226155821";
import { loadBranches, branchesOn, branchesFor, inScope, branchBadge, branchName, roomName, branchOf, myBranchIds, guardRoom } from "../branches.js?v=20261226155821";
import { notifyInstructors } from "../notify.js?v=20261226155821";

const statuses = ["open", "running", "finished", "cancelled", "archived"];
let cache = { courses: [], instructors: [] };

async function loadRefs() {
  roomRefs = (await loadBranches()).rooms;
  const [c, i] = await Promise.all([fs.getDocs(col("courses")), can(session(), "instructors", "view") ? fs.getDocs(col("instructors")) : Promise.resolve({ docs: [] })]);
  cache.courses = c.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted && x.status !== "archived");
  cache.instructors = i.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted && x.status !== "archived");
}

// اختيارات الفروع والقاعات في فورم المجموعة
let roomRefs = [];
const branchOptionsList = () => {
  const ids = myBranchIds();
  return branchesFor(ids).map((b) => ({ value: b.id, label: b.name }));
};
const roomOptionsList = () => roomRefs.map((r) => ({ value: r.id, label: `${branchName(r.branchId)} — ${r.name}${r.capacity ? ` (${r.capacity})` : ""}` }));

const seats = (g) => Math.max(0, (Number(g.capacity) || 0) - (Number(g.enrolledCount) || 0));

export function groupsTable(groups, withCourse = true) {
  if (!groups.length) return `<p class="text-muted small mb-0">${t("no_data")}</p>`;
  return `<div class="table-responsive"><table class="table table-sm table-hover align-middle mb-0">
    <thead><tr><th>${t("code")}</th>${withCourse ? `<th>${t("course")}</th>` : ""}<th>${t("start_date")}</th><th>${t("mode")}</th><th>${t("instructors")}</th><th>${t("seats")}</th><th>${t("status")}</th></tr></thead>
    <tbody>${groups.map((g) => `<tr class="row-link" onclick="location.hash='#group/${g.id}'">
      <td><span class="badge text-bg-light font-monospace">${esc(g.code)}</span></td>
      ${withCourse ? `<td>${esc(g.courseName)}</td>` : ""}
      <td dir="ltr" class="text-end">${esc(g.startDate || "-")}</td>
      <td>${t("mode_" + (g.mode || "offline"))}</td>
      <td class="small">${esc((g.instructorNames || []).join("، ") || "-")}</td>
      <td><span class="${seats(g) ? "text-success" : "text-danger"} fw-semibold">${seats(g)}</span> / ${esc(g.capacity)}</td>
      <td>${statusBadge(g.status)}</td></tr>`).join("")}</tbody></table></div>`;
}

export const view = crudView({
  coll: "groups", title: "groups", addLabel: "add_group", detail: "group",
  scope: (x) => inScope(x, { onlineFree: true }),
  // القاعات بتتفلتر حسب الفرع المختار
  formReady: (form) => {
    if (!form || !form.branchId) return;
    // بنبني اختيارات القاعة من جديد (Safari على الآيفون ما بيخبّيش الاختيارات بـ hidden)
    const keep = form.roomId.value;
    const sync = () => {
      const b = form.branchId.value, online = form.mode.value === "online", cur = form.roomId.value || keep;
      form.roomId.innerHTML = `<option value="">—</option>${roomRefs.filter((r) => r.branchId === b).map((r) => `<option value="${esc(r.id)}" ${r.id === cur ? "selected" : ""}>${esc(r.name)}${r.capacity ? ` (${r.capacity})` : ""}</option>`).join("")}`;
      form.roomId.disabled = online;
    };
    form.branchId.addEventListener("change", sync); form.mode.addEventListener("change", sync); sync();
  },

  makeCode: async (data) => {
    const course = cache.courses.find((c) => c.id === data.courseId);
    const n = await nextNumber(`groups_${data.courseId}`);
    const f = await codeFormat("groups");
    return `${course.code}${f.sep}${f.prefix}${String(n).padStart(Number(f.digits) || 1, "0")}`;
  },
  fields: async (existing) => {
    await loadRefs();
    const lockPrice = !hasSpecial(session(), "changePrice");
    return [
      { name: "courseId", label: "course", type: "select", required: true, disabled: !!existing, options: cache.courses.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` })) },
      { name: "status", label: "status", type: "select", default: "open", options: statuses.map((s) => ({ value: s, label: t("st_" + s) })) },
      { name: "startDate", label: "start_date", type: "date" },
      { name: "endDate", label: "end_date", type: "date" },
      { name: "schedule", label: "schedule", col: "col-12", hint: "schedule_hint" },
      { name: "mode", label: "mode", type: "select", default: "offline", options: ["offline", "online"].map((m) => ({ value: m, label: t("mode_" + m) })) },
      ...(branchesOn() ? [
        { name: "branchId", label: "branch", type: "select", empty: true, default: existing ? (existing.mode === "online" && !existing.branchId ? "" : branchOf(existing)) : (myBranchIds() || [branchesFor(null)[0] ? branchesFor(null)[0].id : ""])[0], options: branchOptionsList(), hint: "branch_online_hint" },
        { name: "roomId", label: "room", type: "select", empty: true, options: roomOptionsList() }
      ] : []),
      { name: "capacity", label: "capacity", type: "number", min: 1, required: true },
      { name: "location", label: "location" },
      { name: "price", label: "group_price", type: "number", min: 0, disabled: lockPrice, hint: lockPrice ? "price_from_course" : "price_default_hint" },
      { name: "waGroup", label: "wa_group", type: "url", ltr: true, col: "col-12", hint: "wa_group_hint" },
      { name: "instructorIds", label: "instructors", type: "checks", col: "col-12", options: cache.instructors.map((i) => ({ value: i.id, label: `${i.code} — ${i.name}` })) }
    ];
  },
  prepare: async (data, existing, form) => {
    const courseId = existing ? existing.courseId : data.courseId;
    const course = cache.courses.find((c) => c.id === courseId) || {};
    if (!existing) {
      if (!course.id) throw new UserError("required");
      data.courseCode = course.code; data.courseName = course.name; data.enrolledCount = 0;
      if (data.price == null) data.price = Number(course.price) || 0;
    } else if (data.price == null && !("price" in data)) { /* السعر مقفول */ }
    if (data.capacity < 1) throw new UserError("err_capacity");
    if (branchesOn()) {
      data.branchId = data.branchId || "";
      if (data.mode !== "online" && !data.branchId) throw new UserError("err_branch_required");
      const mine = myBranchIds();
      if (data.branchId && mine && !mine.includes(data.branchId) && !(existing && existing.branchId === data.branchId)) throw new UserError("no_permission");
      const room = (await loadBranches()).rooms.find((r) => r.id === data.roomId);
      if (data.roomId && (!room || room.branchId !== data.branchId)) throw new UserError("err_room_branch");
      if (data.mode === "online") data.roomId = "";
      if (existing && data.roomId && data.roomId !== (existing.roomId || "")) {
        const now = (await import("../enroll.js?v=20261226155821")).today();
        const upcoming = (await fs.getDocs(fs.query(col("sessions"), fs.where("groupId", "==", existing.id)))).docs.map((d) => d.data())
          .filter((x) => !x.deleted && x.date >= now && x.startTime && x.endTime);
        await guardRoom(form, data.roomId, upcoming.map((x) => ({ date: x.date, startTime: x.startTime, endTime: x.endTime })), { exceptGroupId: existing.id });
      }
    }
    if (data.waGroup && !/^https:\/\/chat\.whatsapp\.com\//i.test(data.waGroup)) throw new UserError("err_wa_group");
    if (data.instructorIds) data.instructorNames = data.instructorIds.map((iid) => (cache.instructors.find((i) => i.id === iid) || {}).name || "");
    data.name = data.courseName || existing?.courseName || "";
    return data;
  },
  // المحاضر الجديد على المجموعة بيوصله إشعار
  afterSave: async (id, doc, existing) => {
    const added = (doc.instructorIds || []).filter((i) => !((existing && existing.instructorIds) || []).includes(i));
    if (added.length) notifyInstructors(added, "inst_group", { group: doc.code, course: doc.courseName }, `#group/${id}`);
  },
  columns: [
    { key: "code", label: "code", render: (x) => `<span class="badge text-bg-light font-monospace">${esc(x.code)}</span>` },
    { key: "courseName", label: "course" },
    { key: "startDate", label: "start_date", sm: false, render: (x) => `<span dir="ltr">${esc(x.startDate || "-")}</span>` },
    { key: "branchId", label: "branch", sm: false, render: (x) => (branchesOn() ? branchBadge(x) : "-") },
    { key: "mode", label: "mode", sm: false, render: (x) => t("mode_" + (x.mode || "offline")) },
    { key: "instructorNames", label: "instructors", render: (x) => `<span class="small">${esc((x.instructorNames || []).join("، ") || "-")}</span>` },
    { key: "capacity", label: "seats", render: (x) => `<span class="${seats(x) ? "text-success" : "text-danger"} fw-semibold">${seats(x)}</span> / ${esc(x.capacity)}` },
    { key: "status", label: "status", render: (x) => statusBadge(x.status) }
  ]
});

export const render = (root) => view.render(root);

const GROUP_TABS = [["sessions", "bi-calendar-check", "sessions_attendance"], ["students", "bi-people", "group_students"], ["evaluations", "bi-star-half", "group_evaluations"], ["content", "bi-collection-play", "content"], ["info", "bi-info-circle", "group_info"]];
let groupTab = "sessions";

export async function renderDetail(root, id) {
  const S = session();
  const g = await getOne("groups", id);
  if (!g || g.deleted) { root.innerHTML = `<div class="alert alert-warning">${t("not_found")}</div>`; return; }
  await loadBranches();
  if (!inScope(g, { onlineFree: true })) { root.innerHTML = `<div class="alert alert-warning">${t("not_in_your_branches")}</div>`; return; }
  root.innerHTML = `
    <a href="#course/${g.courseId}" class="small text-decoration-none"><i class="bi bi-arrow-right"></i> ${esc(g.courseName)}</a>
    <div class="d-flex flex-wrap align-items-center gap-2 my-3">
      <span class="badge text-bg-dark font-monospace fs-6">${esc(g.code)}</span>
      <h1 class="h4 fw-bold mb-0">${esc(g.courseName)}</h1> ${statusBadge(g.status)}
      <span class="ms-auto d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-sm btn-outline-success btn-wide" id="xlsBtn"><i class="bi bi-file-earmark-excel"></i> ${t("export_excel")}</button>
        ${can(S, "groups", "edit") ? `<button id="editBtn" class="btn btn-sm btn-outline-secondary btn-wide"><i class="bi bi-pencil-square"></i> ${t("edit")}</button>` : ""}
      </span>
    </div>
    <div class="group-summary">
      ${g.schedule ? `<span><i class="bi bi-calendar-week"></i> ${esc(g.schedule)}</span>` : ""}
      <span><i class="bi bi-people"></i> ${t("seats")}: <b>${seats(g)} / ${esc(g.capacity)}</b></span>
      <span><i class="bi bi-person-video3"></i> ${esc((g.instructorNames || []).join("، ") || "-")}</span>
      <span><i class="bi bi-${g.mode === "online" ? "camera-video" : "geo-alt"}"></i> ${t("mode_" + (g.mode || "offline"))}${branchesOn() && g.mode !== "online" ? ` · ${esc(branchName(branchOf(g)))}${g.roomId ? ` — ${esc(roomName(g.roomId))}` : ""}` : ""}${g.location && g.mode !== "online" && !(g.roomId && g.location.trim() === roomName(g.roomId)) ? ` · ${esc(g.location)}` : ""}</span>
    </div>
    <ul class="nav nav-pills report-tabs stu-tabs mb-3" role="tablist">${GROUP_TABS.map(([k, i, l]) => `<li class="nav-item" role="presentation">
      <button type="button" class="nav-link" role="tab" data-gtab="${k}" aria-controls="gpane_${k}"><i class="bi ${i}"></i> ${t(l)}</button></li>`).join("")}</ul>
    <div class="row g-3">
      <div class="col-12" id="gpane_info" role="tabpanel" data-gpane="info"><div class="row g-3">
      <div class="col-lg-6"><div class="card card-soft p-4 h-100">
        ${infoGrid([["start_date", `<span dir="ltr">${esc(g.startDate)}</span>`], ["end_date", `<span dir="ltr">${esc(g.endDate)}</span>`], ["schedule", esc(g.schedule)],
          ["mode", t("mode_" + (g.mode || "offline"))], ["location", esc(g.location)], ["online_link", `${linkBtn(g.link, { label: true })} ${linkEditBtn("")}`], ["wa_group", g.waGroup ? waGroupBtn(g) : ""],
          ["group_price", fmtMoney(g.price)], ["seats", `${seats(g)} / ${esc(g.capacity)}`]])}
      </div></div>
      <div class="col-lg-6"><div class="card card-soft p-4 h-100">
        <h2 class="h6 fw-bold mb-3">${t("instructors")}</h2>
        ${(g.instructorIds || []).length ? g.instructorIds.map((iid, i) => `<a href="#instructor/${iid}" class="badge text-bg-light text-decoration-none fs-6 fw-normal me-1 mb-1">${esc((g.instructorNames || [])[i] || iid)}</a>`).join("") : `<span class="text-muted small">${t("no_data")}</span>`}
      </div></div></div></div>
      <div class="col-12" id="gpane_students" role="tabpanel" data-gpane="students"><div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3">${t("group_students")}</h2><div id="stuBox"></div></div></div>
      <div class="col-12" id="gpane_sessions" role="tabpanel" data-gpane="sessions"><div class="card card-soft p-4" id="sesBox"></div></div>
      <div class="col-12" id="gpane_evaluations" role="tabpanel" data-gpane="evaluations"><div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3">${t("group_evaluations")}</h2><div id="evBox"></div></div></div>
      <div class="col-12" id="gpane_content" role="tabpanel" data-gpane="content"><div class="card card-soft p-4" id="contentBox"></div></div>
    </div>`;
  // التاب المختار بيفضل زي ما هو (الافتراضي المحاضرات والحضور، لأنه الشغل اليومي)
  const showTab = (k) => {
    groupTab = k;
    root.querySelectorAll("[data-gtab]").forEach((b) => { const on = b.dataset.gtab === k; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
    root.querySelectorAll("[data-gpane]").forEach((p) => p.classList.toggle("d-none", p.dataset.gpane !== k));
  };
  root.querySelectorAll("[data-gtab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.gtab)));
  showTab(groupTab);
  import("../enroll.js?v=20261226155821").then((m) => m.enrolledStudents(root.querySelector("#stuBox"), "groupId", id));
  import("../ops.js?v=20261226155821").then((m) => {
    const evBox = root.querySelector("#evBox");
    const refreshEv = () => m.groupEvaluations(evBox, g);
    // بعد ما الحضور يتسجل، جدول التقييم بيتحدث معاه
    m.groupSessions(root.querySelector("#sesBox"), g, refreshEv, { onLinkChange: () => renderDetail(root, id) });
    root.querySelector('.info-grid [data-link-edit]')?.addEventListener("click", () => m.openLinkEditor(g, null, () => renderDetail(root, id)));
    refreshEv();
    m.contentSection(root.querySelector("#contentBox"), { courseId: g.courseId, courseName: g.courseName, group: g });
  });
  // Excel المجموعة: كشف الحضور (طالب × محاضرة) + جداول الصفحة
  root.querySelector("#xlsBtn").addEventListener("click", async () => {
    const [xl, ops] = await Promise.all([import("../excel.js?v=20261226155821"), import("../ops.js?v=20261226155821")]);
    const sheets = [];
    if (can(S, "sessions", "view") && can(S, "enrollments", "view")) {
      const [sessions, enr, policy] = await Promise.all([ops.groupSessionsList(g.id),
        fs.getDocs(fs.query(col("enrollments"), fs.where("groupId", "==", g.id), fs.where("status", "==", "active"))).then((s) => s.docs.map((d) => d.data()).filter((e) => !e.deleted)),
        ops.loadAttPolicy()]);
      const done = sessions.filter((x) => Object.keys(x.attendance || {}).length);
      const cell = (raw) => { const a = ops.normAtt(raw); return a ? t("att_" + a.s) + (a.x ? ` (${t("with_excuse")})` : "") : ""; };
      sheets.push({ name: t("att_sheet"), rows: [
        [t("code"), t("name"), ...done.map((x) => `${x.no || ""} - ${x.date}`), t("attendance_rate")],
        ...enr.sort((a, b) => (a.studentCode || "").localeCompare(b.studentCode || "")).map((e) => {
          const st = ops.attStats(done, e.studentId);
          return [e.studentCode, e.studentName, ...done.map((x) => cell((x.attendance || {})[e.studentId])), st.pct == null ? "" : st.pct];
        })] });
    }
    root.querySelectorAll("table.table").forEach((tb, i) => {
      const h = (tb.closest(".card") || root).querySelector("h2, h3, h6");
      sheets.push({ name: h ? h.textContent.trim() : `${g.code} ${i + 1}`, rows: xl.tableRows(tb) });
    });
    xl.exportXlsx(`${g.code} ${new Date().toISOString().slice(0, 10)}`, sheets);
  });
  if (root.querySelector("#editBtn")) root.querySelector("#editBtn").addEventListener("click", () => view.openForm(g, () => renderDetail(root, id)));
}
