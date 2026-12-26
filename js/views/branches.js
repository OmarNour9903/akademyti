// الفروع: إدارة الفروع والقاعات (المدير)، جدول القاعات (المشغول والفاضي)، وداشبورد الفروع واقتراحات توزيع الطلاب
import { fs, db } from "../firebase.js?v=20261226155821";
import { t } from "../i18n.js?v=20261226155821";
import { esc, toast, openModal, confirmBox, UserError } from "../util.js?v=20261226155821";
import { col, ref, audit, session, softDelete } from "../data.js?v=20261226155821";
import { can } from "../perms.js?v=20261226155821";
import { loadRental, hoursOf } from "../rental.js?v=20261226155821";
import { renderSchedule } from "../roomschedule.js?v=20261226155821";
import { loadBranches, resetBranches, branchOf, branchName, roomName, toMin, fromMin, myBranchIds, branchForArea, normArea, areaOwner, syncBranchFields } from "../branches.js?v=20261226155821";

let tab = "list";
let weekStart = null;
let schedBranch = "";
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const t12 = (hm) => { const n = toMin(hm); if (n == null) return ""; const h = Math.floor(n / 60), m = n % 60; return `${((h + 11) % 12) + 1}${m ? ":" + pad(m) : ""} ${t(h < 12 ? "am" : "pm")}`; };
const satOf = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 1) % 7)); return x; };

export async function render(root) {
  const S = session();
  const isAdmin = S.role === "admin";
  const tabs = [isAdmin && ["list", "bi-diagram-2", "branches_rooms"], (isAdmin || can(S, "sessions", "view")) && ["schedule", "bi-calendar3-week", "rooms_schedule"], isAdmin && ["overview", "bi-speedometer", "branches_dashboard"]].filter(Boolean);
  if (!tabs.find((x) => x[0] === tab)) tab = tabs[0][0];
  root.innerHTML = `<h1 class="h4 fw-bold mb-3">${t("branches")}</h1>
    <ul class="nav nav-pills mb-3 flex-wrap">${tabs.map(([k, i, l]) => `<li class="nav-item"><button type="button" class="nav-link ${k === tab ? "active" : ""}" data-tab="${k}"><i class="bi ${i}"></i> ${t(l)}</button></li>`).join("")}</ul>
    <div id="tabBody"><div class="text-center py-4"><div class="spinner-border"></div></div></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(root); }));
  const box = root.querySelector("#tabBody");
  const reload = () => { resetBranches(); render(root); };
  try {
    const data = await loadBranches(true);
    if (tab === "list") listTab(box, data, reload);
    else if (tab === "schedule") await scheduleTab(box, data);
    else await overviewTab(box, data);
  } catch (e) { console.error(e); box.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`; }
}

// ===== الفروع والقاعات =====
function listTab(box, { branches, rooms }, reload) {
  box.innerHTML = `<div class="d-flex flex-wrap gap-2 mb-3"><p class="text-muted small mb-0 flex-grow-1">${t("branches_hint")}</p>
      <button type="button" class="btn btn-brand btn-sm" id="addBranch"><i class="bi bi-plus-lg"></i> ${t("add_branch")}</button></div>
    ${branches.length ? `<div class="row g-3">${branches.map((b) => {
      const rs = rooms.filter((r) => r.branchId === b.id);
      return `<div class="col-lg-6"><div class="card card-soft p-4 h-100">
        <div class="d-flex align-items-start gap-2 mb-2"><div class="flex-grow-1 min-w-0"><h2 class="h6 fw-bold mb-1"><i class="bi bi-geo-alt text-brand"></i> ${esc(b.name)} ${b.isMain ? `<span class="badge text-bg-light">${t("main_branch")}</span>` : ""}</h2>
          <div class="small text-muted">${esc(b.address || "")}${b.phone ? ` · <bdi dir="ltr">${esc(b.phone)}</bdi>` : ""} · ${t("working_hours")} ${t12(hoursOf(b).open)} – ${t12(hoursOf(b).close)}</div></div>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-bedit="${b.id}" aria-label="${t("edit")}"><i class="bi bi-pencil-square"></i></button>
          ${b.isMain ? "" : `<button type="button" class="btn btn-sm btn-outline-danger" data-bdel="${b.id}" aria-label="${t("delete")}"><i class="bi bi-trash3"></i></button>`}</div>
        <div class="small mb-3"><span class="text-muted">${t("covered_areas")}:</span> ${(b.areas || []).length ? b.areas.map((a) => `<span class="area-chip">${esc(a)}</span>`).join("") : `<span class="text-muted">${t("no_areas")}</span>`}</div>
        <div class="d-flex align-items-center mb-2"><b class="small">${t("rooms")} (${rs.length})</b>
          <button type="button" class="btn btn-sm btn-outline-primary ms-auto btn-wide" data-radd="${b.id}"><i class="bi bi-plus-lg"></i> ${t("add_room")}</button></div>
        ${rs.length ? `<ul class="room-list">${rs.map((r) => `<li><i class="bi bi-door-open"></i><span class="flex-grow-1">${esc(r.name)} <span class="text-muted small">· ${t("capacity")} ${esc(r.capacity || "-")}${r.hourPrice ? ` · ${esc(r.hourPrice)} ${t("currency")}/${t("rn_hour")}` : ""}</span></span>
          <button type="button" class="btn btn-sm btn-link p-1" data-redit="${r.id}" aria-label="${t("edit")}"><i class="bi bi-pencil"></i></button>
          <button type="button" class="btn btn-sm btn-link text-danger p-1" data-rdel="${r.id}" aria-label="${t("delete")}"><i class="bi bi-x-lg"></i></button></li>`).join("")}</ul>` : `<p class="small text-muted mb-0">${t("no_rooms")}</p>`}
      </div></div>`;
    }).join("")}</div>` : `<div class="card card-soft p-5 text-center"><i class="bi bi-diagram-2 fs-1 text-muted d-block mb-2"></i><p class="mb-3">${t("no_branches")}</p></div>`}`;
  box.querySelector("#addBranch").addEventListener("click", () => openBranch(null, !branches.length, reload));
  box.querySelectorAll("[data-bedit]").forEach((b) => b.addEventListener("click", () => openBranch(branches.find((x) => x.id === b.dataset.bedit), false, reload)));
  box.querySelectorAll("[data-bdel]").forEach((b) => b.addEventListener("click", async () => {
    const x = branches.find((y) => y.id === b.dataset.bdel);
    if (!(await confirmBox(`${t("confirm_delete")} "${x.name}"؟ ${t("branch_delete_note")}`))) return;
    await softDelete("branches", x.id, x.name);
    toast(t("moved_to_trash")); reload();
  }));
  box.querySelectorAll("[data-radd]").forEach((b) => b.addEventListener("click", () => openRoom(null, b.dataset.radd, branches, reload)));
  box.querySelectorAll("[data-redit]").forEach((b) => b.addEventListener("click", () => { const r = rooms.find((x) => x.id === b.dataset.redit); openRoom(r, r.branchId, branches, reload); }));
  box.querySelectorAll("[data-rdel]").forEach((b) => b.addEventListener("click", async () => {
    const r = rooms.find((x) => x.id === b.dataset.rdel);
    if (!(await confirmBox(`${t("confirm_delete")} "${r.name}"؟`))) return;
    await softDelete("rooms", r.id, `${branchName(r.branchId)} — ${r.name}`);
    toast(t("moved_to_trash")); reload();
  }));
}

// الفرع ليه مواعيد خاصة؟ (الفروع القديمة: لو مواعيدها مختلفة عن الافتراضي)
const hoursOwn = (b) => !!b && (b.ownHours ?? (!!b.openTime && (b.openTime !== "09:00" || (b.closeTime || "22:00") !== "22:00")));
function openBranch(b, first, done) {
  const v = (k, d = "") => esc(b ? b[k] ?? d : d);
  const html = `<div class="row g-3">
    <div class="col-md-6"><label class="form-label" for="bName">${t("branch_name")} <span class="text-danger">*</span></label><input id="bName" name="name" class="form-control" required value="${v("name")}" placeholder="${t("branch_name_ph")}"></div>
    <div class="col-md-6"><label class="form-label" for="bPhone">${t("phone")}</label><input id="bPhone" name="phone" class="form-control" dir="ltr" value="${v("phone")}"></div>
    <div class="col-12"><label class="form-label" for="bAddr">${t("address")}</label><input id="bAddr" name="address" class="form-control" value="${v("address")}"></div>
    <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="bOwn" name="ownHours" ${hoursOwn(b) ? "checked" : ""}>
      <label class="form-check-label" for="bOwn">${t("rn_branch_own_hours")}</label><div class="form-text mt-0">${t("rn_branch_own_hours_hint")}</div></div></div>
    <div class="col-6 b-hours"><label class="form-label" for="bOpen">${t("opens_at")}</label><input id="bOpen" name="openTime" type="time" class="form-control" value="${v("openTime", "09:00")}"></div>
    <div class="col-6 b-hours"><label class="form-label" for="bClose">${t("closes_at")}</label><input id="bClose" name="closeTime" type="time" class="form-control" value="${v("closeTime", "22:00")}"></div>
    <div class="col-12"><label class="form-label" for="bAreas">${t("covered_areas")}</label><textarea id="bAreas" name="areas" rows="2" class="form-control" placeholder="${t("areas_ph")}">${esc((b && b.areas || []).join("، "))}</textarea>
      <div class="form-text">${t("areas_hint")}</div></div>
    ${first ? `<div class="col-12"><div class="alert alert-info small mb-0">${t("first_branch_note")}</div></div>` : ""}
  </div>`;
  openModal(b ? `${t("edit")} — ${b.name}` : t("add_branch"), html, async (form) => {
    const name = form.name.value.trim();
    if (!name) throw new UserError("required");
    // نفس المنطقة متتكتبش مرتين، ومتبقاش تبع فرعين (عشان اقتراح الفرع الأقرب يبقى واضح)
    const seen = new Set(), areas = [];
    form.areas.value.split(/[،,\n]/).map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean).forEach((a) => {
      const n = normArea(a);
      if (seen.has(n)) return;
      seen.add(n);
      const owner = areaOwner(a, b ? b.id : "");
      if (owner) { const e = new UserError("area_dup"); e.userMessage = t("area_dup").replace("{a}", owner.area).replace("{b}", owner.branch.name); throw e; }
      const old = b ? (b.areas || []).find((x) => normArea(x) === n) : null;
      areas.push(old || a);
    });
    if (form.openTime.value && form.closeTime.value && toMin(form.closeTime.value) <= toMin(form.openTime.value)) throw new UserError("err_hours_range");
    const data = { name, phone: form.phone.value.trim(), address: form.address.value.trim(), ownHours: form.ownHours.checked, openTime: form.openTime.value || "09:00", closeTime: form.closeTime.value || "22:00", areas };
    if (b) {
      await fs.updateDoc(ref("branches", b.id), { ...data, updatedAt: fs.serverTimestamp() });
      await audit("update", "branches", b.id, name, { name: b.name, areas: b.areas || [] }, data);
    } else {
      const r = fs.doc(col("branches"));
      await fs.setDoc(r, { ...data, isMain: !!first, deleted: false, createdAt: fs.serverTimestamp() });
      await audit("create", "branches", r.id, name, null, data);
      // أول فرع: المجموعات والطلاب الحاليين بيتسجلوا عليه
      if (first) { resetBranches(); await syncBranchFields().catch((e) => console.error(e)); }
      // حد الفروع في باقة المنصة: تنبيه بس، من غير منع
      import("../billing.js?v=20261226155821").then(async (m) => {
        const bl = await m.loadBilling(session().tenant.id);
        const max = bl && bl.activatedAt ? Number(bl.maxBranches || (bl.snapshot || {}).maxBranches) || 0 : 0;
        const n = (await loadBranches(true)).branches.length;
        if (max && n > max) toast(t("over_branch_limit").replace("{n}", max), "warning");
      }).catch(() => {});
    }
    toast(t("saved")); done();
  }, { size: "md" });
  { const f = document.getElementById("appModalForm"); const sync = () => f.querySelectorAll(".b-hours").forEach((x) => x.classList.toggle("d-none", !f.ownHours.checked)); f.ownHours.addEventListener("change", sync); sync(); }
}

function openRoom(r, branchId, branches, done) {
  const html = `<div class="row g-3">
    <div class="col-12"><label class="form-label" for="rBranch">${t("branch")}</label><select id="rBranch" name="branchId" class="form-select">${branches.map((b) => `<option value="${b.id}" ${b.id === branchId ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></div>
    <div class="col-md-8"><label class="form-label" for="rName">${t("room_name")} <span class="text-danger">*</span></label><input id="rName" name="name" class="form-control" required value="${esc(r ? r.name : "")}" placeholder="${t("room_name_ph")}"></div>
    <div class="col-md-4"><label class="form-label" for="rCap">${t("capacity")}</label><input id="rCap" name="capacity" type="number" min="1" class="form-control" value="${esc(r ? r.capacity ?? "" : "")}"></div>
    <div class="col-md-6"><label class="form-label" for="rPrice">${t("rn_room_hour_price")}</label><input id="rPrice" name="hourPrice" type="number" min="0" step="any" class="form-control" value="${esc(r ? r.hourPrice ?? "" : "")}"><div class="form-text">${t("rn_room_hour_price_hint")}</div></div>
  </div>`;
  openModal(r ? `${t("edit")} — ${r.name}` : t("add_room"), html, async (form) => {
    const name = form.name.value.trim();
    if (!name) throw new UserError("required");
    const data = { name, branchId: form.branchId.value, capacity: form.capacity.value ? Number(form.capacity.value) : null, hourPrice: form.hourPrice.value ? Number(form.hourPrice.value) : 0 };
    if (r) { await fs.updateDoc(ref("rooms", r.id), { ...data, updatedAt: fs.serverTimestamp() }); await audit("update", "rooms", r.id, name, { name: r.name }, data); }
    else { const x = fs.doc(col("rooms")); await fs.setDoc(x, { ...data, deleted: false, createdAt: fs.serverTimestamp() }); await audit("create", "rooms", x.id, `${branchName(data.branchId)} — ${name}`, null, data); }
    toast(t("saved")); done();
  }, { size: "md" });
}

// ===== جدول القاعات: المشغول والفاضي في الأسبوع =====
async function weekBusy(from, to) {
  const [groups, sessions] = await Promise.all([
    fs.getDocs(col("groups")).then(rows),
    fs.getDocs(fs.query(col("sessions"), fs.where("date", ">=", from), fs.where("date", "<=", to))).then(rows)
  ]);
  const gmap = Object.fromEntries(groups.map((g) => [g.id, g]));
  return sessions.map((s) => {
    const g = gmap[s.groupId] || {};
    return { ...s, roomId: s.roomId || g.roomId || "", start: s.startTime || g.startTime || "", end: s.endTime || g.endTime || "", groupCode: s.groupCode || g.code, courseName: s.courseName || g.courseName };
  }).filter((s) => s.roomId && toMin(s.start) != null && toMin(s.end) != null);
}
function freeSlots(busy, open, close) {
  const out = []; let cur = toMin(open);
  busy.map((b) => [toMin(b.start), toMin(b.end)]).sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { if (a - cur >= 30) out.push([cur, a]); cur = Math.max(cur, b); });
  if (toMin(close) - cur >= 30) out.push([cur, toMin(close)]);
  return out;
}
async function scheduleTab(box, data) {
  const c = await loadRental();
  const S = session();
  const onFree = c.roomsOn && can(S, "roomBookings", "add") ? async (roomId, date, start, end, again) => {
    const m = await import("./rentals.js?v=20261226155821");
    m.openBooking({ roomId, date, start, end: fromMin(Math.min(toMin(end), toMin(start) + 120)) }, again);
  } : null;
  await renderSchedule(box, { ...data, onFree });
}

async function overviewTab(box, { branches, rooms }) {
  if (!branches.length) { box.innerHTML = `<div class="card card-soft p-4 text-muted">${t("no_branches")}</div>`; return; }
  const ws = satOf(new Date()), from = iso(ws), to = iso(addDays(ws, 6)), todayIso = iso(new Date());
  const [students, groups, enrolls, busy] = await Promise.all([
    fs.getDocs(col("students")).then(rows), fs.getDocs(col("groups")).then(rows),
    fs.getDocs(fs.query(col("enrollments"), fs.where("status", "==", "active"))).then(rows), weekBusy(from, to)
  ]);
  const live = groups.filter((g) => ["open", "running"].includes(g.status));
  const card = (b) => {
    const gs = live.filter((g) => g.mode !== "online" && branchOf(g) === b.id);
    const cap = gs.reduce((s, g) => s + (Number(g.capacity) || 0), 0), enr = gs.reduce((s, g) => s + (Number(g.enrolledCount) || 0), 0);
    const fill = cap ? Math.round((enr / cap) * 100) : null;
    const rs = rooms.filter((r) => r.branchId === b.id);
    const open = (toMin(hoursOf(b).close) - toMin(hoursOf(b).open)) * 7 * rs.length;
    const booked = busy.filter((s) => rs.some((r) => r.id === s.roomId)).reduce((m, s) => m + Math.max(0, toMin(s.end) - toMin(s.start)), 0);
    const use = open ? Math.round((booked / open) * 100) : null;
    const today = busy.filter((s) => s.date === todayIso && rs.some((r) => r.id === s.roomId)).length;
    const home = students.filter((s) => branchOf(s) === b.id).length;
    const meter = (p) => `<progress class="load-meter ${p >= 85 ? "is-high" : p >= 60 ? "is-mid" : ""}" value="${p ?? 0}" max="100"></progress>`;
    return `<div class="col-md-6 col-xl-4"><div class="card card-soft p-4 h-100">
      <h2 class="h6 fw-bold mb-3"><i class="bi bi-geo-alt text-brand"></i> ${esc(b.name)}</h2>
      <div class="stat-row mb-3"><div class="stat-tile"><span class="st-label">${t("home_students")}</span><span class="st-value">${home}</span></div>
        <div class="stat-tile"><span class="st-label">${t("live_groups")}</span><span class="st-value">${gs.length}</span></div>
        <div class="stat-tile"><span class="st-label">${t("today_sessions")}</span><span class="st-value">${today}</span></div></div>
      <div class="small d-flex justify-content-between"><span>${t("seats_filled")}</span><b>${fill == null ? "-" : `${fill}% (${enr}/${cap})`}</b></div>${meter(fill)}
      <div class="small d-flex justify-content-between mt-2"><span>${t("rooms_used_week")}</span><b>${use == null ? "-" : `${use}%`}</b></div>${meter(use)}
    </div></div>`;
  };
  const online = live.filter((g) => g.mode === "online");
  // اقتراحات: الطالب منطقته تبع فرع غير فرعه الأساسي
  const moves = students.map((s) => ({ s, sug: branchForArea(s.area) })).filter(({ s, sug }) => sug && sug !== branchOf(s));
  const noArea = students.filter((s) => !s.area).length;
  const areaCount = {};
  students.forEach((s) => { if (s.area) areaCount[s.area] = (areaCount[s.area] || 0) + 1; });
  box.innerHTML = `<div class="row g-3 mb-3">${branches.map(card).join("")}
      ${online.length ? `<div class="col-md-6 col-xl-4"><div class="card card-soft p-4 h-100"><h2 class="h6 fw-bold mb-3"><i class="bi bi-camera-video text-brand"></i> ${t("online_groups")}</h2>
        <div class="stat-row"><div class="stat-tile"><span class="st-label">${t("live_groups")}</span><span class="st-value">${online.length}</span></div>
        <div class="stat-tile"><span class="st-label">${t("enrolled")}</span><span class="st-value">${online.reduce((s, g) => s + (Number(g.enrolledCount) || 0), 0)}</span></div></div></div></div>` : ""}</div>
    <div class="card card-soft p-4 mb-3"><h2 class="h6 fw-bold mb-1">${t("distribution_title")}</h2><p class="small text-muted">${t("distribution_hint")}</p>
      ${moves.length ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead><tr><th>${t("student")}</th><th>${t("area")}</th><th>${t("home_branch")}</th><th>${t("nearest_branch")}</th><th></th></tr></thead>
        <tbody>${moves.map(({ s, sug }) => `<tr><td>${esc(s.code)} ${esc(s.name)}</td><td>${esc(s.area)}</td><td>${esc(branchName(branchOf(s)))}</td><td class="text-success fw-semibold">${esc(branchName(sug))}</td>
          <td class="text-end"><a href="#student/${s.id}" class="btn btn-sm btn-outline-secondary btn-wide">${t("open_student")}</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="text-muted small mb-0">${t("no_moves")}</p>`}
      ${noArea ? `<p class="small text-warning-emphasis mt-3 mb-0"><i class="bi bi-info-circle"></i> ${noArea} ${t("students_no_area")}</p>` : ""}</div>
    <div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3">${t("students_by_area")}</h2>
      ${Object.keys(areaCount).length ? `<div class="area-bars">${Object.entries(areaCount).sort((a, c) => c[1] - a[1]).map(([a, n]) => `<div><span>${esc(a)} <span class="text-muted small">· ${esc(branchName(branchForArea(a)) || t("no_branch_covers"))}</span></span><b>${n}</b></div>`).join("")}</div>` : `<p class="text-muted small mb-0">${t("no_data")}</p>`}</div>`;
}
