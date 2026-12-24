// جدولة المحاضرات: مواعيد ثابتة متكررة (أيام وساعة وعدد) أو مواعيد مختلفة لكل محاضرة
import { db, fs } from "./firebase.js?v=20261224124304";
import { t, currentLang } from "./i18n.js?v=20261224124304";
import { esc, toast, openModal, UserError } from "./util.js?v=20261224124304";
import { col, ref, audit, session } from "./data.js?v=20261224124304";
import { today } from "./enroll.js?v=20261224124304";
import { hoursBetween, fmtTime } from "./ops.js?v=20261224124304";

// السبت الأول (زي الأسبوع في مصر)
const DAYS = [6, 0, 1, 2, 3, 4, 5];
const dayName = (d) => t("day_" + d);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

// نص المواعيد اللي بيظهر في كل مكان
export function scheduleText(days, start, end) {
  const list = DAYS.filter((d) => days.includes(d)).map(dayName);
  const joined = list.length > 1 ? `${list.slice(0, -1).join("، ")} ${t("and")}${list[list.length - 1]}` : list.join("");
  return `${joined}${start ? ` ${fmtTime(start)}${end ? ` – ${fmtTime(end)}` : ""}` : ""}`;
}

// تواريخ المحاضرات الجاية: من تاريخ البداية في الأيام المختارة لحد ما العدد يكمل
export function generateDates(days, from, count, after = "") {
  const out = [];
  const d = parse(from);
  for (let guard = 0; out.length < count && guard < 800; guard++) {
    const s = iso(d);
    if (days.includes(d.getDay()) && s > after) out.push(s);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export async function openScheduler(group, list, done) {
  const S = session();
  let course = null;
  try { const c = await fs.getDoc(ref("courses", group.courseId)); course = c.exists() ? c.data() : null; } catch (e) { /* مش لازم */ }
  const total = Number(course && course.sessionsCount) || 0;
  const left = Math.max(1, total - list.length) || 8;
  const lastDate = list.reduce((m, x) => (x.date > m ? x.date : m), "");
  const startFrom = lastDate ? lastDate : (group.startDate || today());
  const gDays = group.scheduleDays || [];
  const html = `
    <div class="sched-mode mb-3" role="radiogroup">
      <input type="radio" class="btn-check" name="mode" id="mFixed" value="fixed" ${group.scheduleMode !== "variable" ? "checked" : ""}>
      <label class="btn btn-outline-secondary" for="mFixed"><i class="bi bi-arrow-repeat"></i> ${t("sched_fixed")}<small>${t("sched_fixed_hint")}</small></label>
      <input type="radio" class="btn-check" name="mode" id="mVar" value="variable" ${group.scheduleMode === "variable" ? "checked" : ""}>
      <label class="btn btn-outline-secondary" for="mVar"><i class="bi bi-calendar3"></i> ${t("sched_variable")}<small>${t("sched_variable_hint")}</small></label>
    </div>
    ${list.length ? `<p class="small text-muted">${t("sched_existing")} <b>${list.length}</b>${lastDate ? ` — ${t("sched_last")} <bdi>${esc(lastDate)}</bdi>` : ""}. ${t("sched_append_note")}</p>` : ""}
    <div id="fixedBox">
      <div class="form-label">${t("sched_days")} <span class="text-danger">*</span></div>
      <div class="day-picks mb-3">${DAYS.map((d) => `<input type="checkbox" class="btn-check" id="day${d}" value="${d}" name="days" ${gDays.includes(d) ? "checked" : ""}><label class="btn btn-sm btn-outline-secondary" for="day${d}">${dayName(d)}</label>`).join("")}</div>
      <div class="row g-3">
        <div class="col-6 col-md-3"><label class="form-label" for="sFrom">${t("from_time")} <span class="text-danger">*</span></label><input id="sFrom" name="startTime" type="time" class="form-control" value="${esc(group.startTime || "")}"></div>
        <div class="col-6 col-md-3"><label class="form-label" for="sTo">${t("to_time")}</label><input id="sTo" name="endTime" type="time" class="form-control" value="${esc(group.endTime || "")}"></div>
        <div class="col-6 col-md-3"><label class="form-label" for="sStart">${t("sched_start_from")}</label><input id="sStart" name="startDate" type="date" class="form-control" value="${esc(startFrom)}"></div>
        <div class="col-6 col-md-3"><label class="form-label" for="sCount">${t("sched_count")} <span class="text-danger">*</span></label><input id="sCount" name="count" type="number" min="1" max="200" class="form-control" value="${left}"></div>
      </div>
      ${total ? `<div class="form-text">${t("sched_course_total")} ${total}</div>` : ""}
    </div>
    <div id="varBox" class="d-none">
      <div id="varRows"></div>
      <button type="button" class="btn btn-sm btn-outline-secondary mt-2" id="addRow"><i class="bi bi-plus-lg"></i> ${t("sched_add_row")}</button>
    </div>
    <div class="sched-preview mt-3" id="preview" aria-live="polite"></div>`;
  const body = openModal(`${t("plan_sessions")} — ${group.code}`, html, async (form) => {
    const mode = form.querySelector("input[name=mode]:checked").value;
    const rows = collect(mode);
    if (!rows.length) throw new UserError(mode === "fixed" ? "sched_need_days" : "sched_need_rows");
    if (rows.some((r) => !r.date)) throw new UserError("required");
    // القاعة مشغولة في نفس الوقت؟ (تحذير، والضغطة التانية بتحفظ)
    if (group.roomId && group.mode !== "online") await (await import("./branches.js?v=20261224124304")).guardRoom(form, group.roomId, rows, { exceptGroupId: group.id });
    let no = list.reduce((m, x) => Math.max(m, x.no || 0), 0);
    const ids = group.instructorIds || [];
    const batch = fs.writeBatch(db);
    rows.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)).forEach((r) => {
      no++;
      batch.set(fs.doc(col("sessions")), {
        no, date: r.date, startTime: r.startTime, endTime: r.endTime, hours: hoursBetween(r.startTime, r.endTime), topic: "", notes: "",
        instructorId: ids[0] || "", instructorName: (group.instructorNames || [])[0] || "", instructorIds: ids,
        groupId: group.id, groupCode: group.code, courseId: group.courseId, courseName: group.courseName,
        attendance: {}, studentIds: [], names: {}, deleted: false, createdAt: fs.serverTimestamp(), createdBy: S.profile.name || ""
      });
    });
    const sched = mode === "fixed"
      ? { scheduleMode: "fixed", scheduleDays: [...new Set(rows.map((r) => parse(r.date).getDay()))], startTime: rows[0].startTime, endTime: rows[0].endTime, schedule: scheduleText([...new Set(rows.map((r) => parse(r.date).getDay()))], rows[0].startTime, rows[0].endTime) }
      // محاضرات إضافية لمجموعة مواعيدها ثابتة: المواعيد الثابتة تفضل زي ما هي
      : group.scheduleMode === "fixed" ? {} : { scheduleMode: "variable", schedule: t("sched_variable_text") };
    if (Object.keys(sched).length) batch.update(ref("groups", group.id), sched);
    await batch.commit();
    await audit("create", "sessions", group.id, `${group.code} — ${t("plan_sessions")} (${rows.length})`, null, { mode, count: rows.length, from: rows[0].date, to: rows[rows.length - 1].date, schedule: sched.schedule });
    import("./notify.js?v=20261224124304").then((m) => m.notifyGroup(group, "sessions_planned", { count: rows.length, from: rows[0].date })).catch(() => {});
    toast(`${t("saved")} — ${rows.length} ${t("session_unit")}`);
    done();
  }, { size: "lg", submitLabel: t("sched_create") });

  // صفوف المواعيد المختلفة
  const varRows = body.querySelector("#varRows");
  const addRow = (r = {}) => {
    const div = document.createElement("div");
    div.className = "row g-2 align-items-end var-row mb-2";
    div.innerHTML = `<div class="col-12 col-md-5"><label class="form-label small">${t("date")}</label><input type="date" class="form-control form-control-sm v-date" value="${esc(r.date || "")}"></div>
      <div class="col-5 col-md-3"><label class="form-label small">${t("from_time")}</label><input type="time" class="form-control form-control-sm v-from" value="${esc(r.startTime || group.startTime || "")}"></div>
      <div class="col-5 col-md-3"><label class="form-label small">${t("to_time")}</label><input type="time" class="form-control form-control-sm v-to" value="${esc(r.endTime || group.endTime || "")}"></div>
      <div class="col-2 col-md-1"><button type="button" class="btn btn-sm btn-outline-danger w-100 v-del" aria-label="${t("delete")}"><i class="bi bi-x-lg"></i></button></div>`;
    div.querySelector(".v-del").addEventListener("click", () => { div.remove(); preview(); });
    varRows.appendChild(div);
  };
  for (let i = 0; i < 3; i++) addRow();
  body.querySelector("#addRow").addEventListener("click", () => { addRow(); preview(); });

  function collect(mode) {
    if (mode === "variable") {
      return [...body.querySelectorAll(".var-row")].map((r) => ({ date: r.querySelector(".v-date").value, startTime: r.querySelector(".v-from").value, endTime: r.querySelector(".v-to").value })).filter((r) => r.date);
    }
    const days = [...body.querySelectorAll("input[name=days]:checked")].map((x) => Number(x.value));
    const count = Math.min(200, Math.max(0, Number(body.querySelector("#sCount").value) || 0));
    const from = body.querySelector("#sStart").value || today();
    if (!days.length || !count) return [];
    // لو فيه محاضرات قبل كده، المواعيد الجديدة بتبدأ بعد آخر محاضرة
    return generateDates(days, from, count, lastDate).map((date) => ({ date, startTime: body.querySelector("#sFrom").value, endTime: body.querySelector("#sTo").value }));
  }
  function preview() {
    const mode = body.querySelector("input[name=mode]:checked").value;
    body.querySelector("#fixedBox").classList.toggle("d-none", mode !== "fixed");
    body.querySelector("#varBox").classList.toggle("d-none", mode !== "variable");
    const rows = collect(mode);
    const fmt = (s) => parse(s).toLocaleDateString(currentLang() === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "short" });
    body.querySelector("#preview").innerHTML = rows.length
      ? `<div class="small fw-semibold mb-2">${t("sched_preview")} (${rows.length})</div><ol class="sched-list">${rows.map((r) => `<li><span>${esc(fmt(r.date))}</span><span class="text-muted">${esc(r.startTime ? fmtTime(r.startTime) : "")}${r.endTime ? ` – ${esc(fmtTime(r.endTime))}` : ""}</span></li>`).join("")}</ol>`
      : `<p class="small text-muted mb-0">${t(mode === "fixed" ? "sched_need_days" : "sched_need_rows")}</p>`;
  }
  body.addEventListener("input", preview);
  body.addEventListener("change", preview);
  preview();
}
