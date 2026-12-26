// الفروع والقاعات: كل فرع ليه قاعاته وخزنته ومجموعاته وطلابه (الفرع الأساسي للطالب)
// الموظف بيشوف الفروع اللي ليه صلاحية عليها بس، والمدير بيشوف الكل.
// أي بيانات قديمة من غير branchId بتتحسب على الفرع الرئيسي (أول فرع اتعمل)، فمفيش داعي نعدّل البيانات القديمة.
import { fs, db } from "./firebase.js?v=20261226155821";
import { col, ref, session } from "./data.js?v=20261226155821";
import { t } from "./i18n.js?v=20261226155821";
import { esc } from "./util.js?v=20261226155821";

const FILTER_KEY = "akd_branch_filter";
let cache = null;

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
const created = (x) => (x.createdAt && x.createdAt.seconds) || 0;

export async function loadBranches(force = false) {
  if (cache && !force) return cache;
  const [b, r] = await Promise.all([
    fs.getDocs(col("branches")).then(rows).catch(() => []),
    fs.getDocs(col("rooms")).then(rows).catch(() => [])
  ]);
  b.sort((x, y) => (y.isMain ? 1 : 0) - (x.isMain ? 1 : 0) || created(x) - created(y));
  r.sort((x, y) => String(x.name).localeCompare(String(y.name), "ar"));
  cache = { branches: b, rooms: r, main: b[0] ? b[0].id : "" };
  return cache;
}
export const resetBranches = () => { cache = null; };
export const branchesOn = () => !!(cache && cache.branches.length);

// الفروع المسموحة للمستخدم الحالي: null = كلها
export function myBranchIds() {
  const S = session();
  if (!branchesOn() || S.role === "admin") return null;
  const p = S.preview || S.profile || {};
  if (p.allBranches) return null;
  return Array.isArray(p.branchIds) ? p.branchIds : [];
}
// فلتر الفرع اللي فوق (اختياري): "" = كل فروعي
export function branchFilter() {
  let f = "";
  try { f = sessionStorage.getItem(FILTER_KEY) || ""; } catch (e) { /* ignore */ }
  const mine = myBranchIds();
  if (f && cache && !cache.branches.find((b) => b.id === f)) f = "";
  if (f && mine && !mine.includes(f)) f = "";
  return f;
}
export function setBranchFilter(id) { try { if (id) sessionStorage.setItem(FILTER_KEY, id); else sessionStorage.removeItem(FILTER_KEY); } catch (e) { /* ignore */ } }

// الفروع الشغالة دلوقتي (حسب الصلاحية والفلتر): null = مفيش قيود
export function activeBranchIds() {
  const f = branchFilter();
  if (f) return [f];
  return myBranchIds();
}
export const branchOf = (doc) => (doc && doc.branchId) || (cache ? cache.main : "");
// المستند في نطاق المستخدم؟ (المجموعة الأونلاين من غير فرع بتظهر للكل)
export function inScope(doc, { onlineFree = false } = {}) {
  const ids = activeBranchIds();
  if (!ids) return true;
  if (onlineFree && doc && doc.mode === "online" && !doc.branchId) return true;
  // الطالب بيظهر في فرعه الأساسي وفي فروع المجموعات اللي مشترك فيها
  if (doc && Array.isArray(doc.branchIds) && doc.branchIds.some((b) => ids.includes(b))) return true;
  return ids.includes(branchOf(doc));
}
// الاشتراك في مجموعة أونلاين من غير فرع بيتحسب على الفرع الأساسي للطالب (عشان ميتكررش في كل فرع)
export const isFreeOnline = (g) => !!g && g.mode === "online" && !g.branchId;
export function enrollInScope(e, group, student) {
  const ids = activeBranchIds();
  if (!ids) return true;
  if (isFreeOnline(group)) return !!student && ids.includes(branchOf(student));
  return !!group && inScope(group);
}
export const branchName = (id) => { const b = cache && cache.branches.find((x) => x.id === (id || cache.main)); return b ? b.name : ""; };
export const roomName = (id) => { const r = cache && cache.rooms.find((x) => x.id === id); return r ? r.name : ""; };
export const branchesFor = (ids) => (cache ? cache.branches.filter((b) => !ids || ids.includes(b.id)) : []);
export const allAreas = () => [...new Set((cache ? cache.branches : []).flatMap((b) => b.areas || []))].sort((a, b) => a.localeCompare(b, "ar"));
// توحيد كتابة المنطقة للمقارنة: "م. نصر" = "مدينة نصر"، "أكتوبر" = "اكتوبر"، "٦" = "6"
export const normArea = (s) => String(s || "").trim()
  .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ـ/g, "")
  .replace(/^م\.\s*/, "مدينه ").replace(/\s+/g, " ").toLowerCase();
// الفرع اللي بيغطي المنطقة
export const branchForArea = (area) => {
  const n = normArea(area);
  return n && cache ? (cache.branches.find((b) => (b.areas || []).some((a) => normArea(a) === n)) || {}).id || "" : "";
};
// المنطقة دي متسجلة في فرع تاني؟ (بترجع الفرع واسم المنطقة زي ما هو مكتوب عنده)
export function areaOwner(area, exceptBranchId) {
  const n = normArea(area);
  for (const b of cache ? cache.branches : []) {
    if (b.id === exceptBranchId) continue;
    const a = (b.areas || []).find((x) => normArea(x) === n);
    if (a) return { branch: b, area: a };
  }
  return null;
}

// تجهيز البيانات لقواعد Firebase (المدير بس): كل مجموعة ليها branchId (فاضي = أونلاين من غير فرع)،
// وكل طالب ليه branchId (الفرع الأساسي) و branchIds (الأساسي + فروع مجموعاته). بيكتب اللي ناقص بس.
export async function syncBranchFields() {
  const S = session();
  if (S.role !== "admin" || S.preview) return 0;
  const c = await loadBranches();
  if (!c.branches.length) return 0;
  const main = c.main;
  const [gs, ss, es] = await Promise.all(["groups", "students", "enrollments"].map((n) => fs.getDocs(col(n))));
  const gb = {}, writes = [];
  gs.docs.forEach((d) => {
    const g = d.data();
    const b = typeof g.branchId === "string" ? g.branchId : (g.mode === "online" ? "" : main);
    gb[d.id] = b;
    if (typeof g.branchId !== "string") writes.push([ref("groups", d.id), { branchId: b }]);
  });
  const byStu = {};
  es.docs.forEach((d) => { const e = d.data(); if (!e.deleted && gb[e.groupId]) (byStu[e.studentId] = byStu[e.studentId] || []).push(gb[e.groupId]); });
  ss.docs.forEach((d) => {
    const s = d.data();
    const home = s.branchId || main;
    const have = Array.isArray(s.branchIds) ? s.branchIds : [];
    const want = [...new Set([home, ...have, ...(byStu[d.id] || [])])];
    if (s.branchId !== home || want.length !== have.length) writes.push([ref("students", d.id), { branchId: home, branchIds: want }]);
  });
  for (let i = 0; i < writes.length; i += 400) {
    const batch = fs.writeBatch(db);
    writes.slice(i, i + 400).forEach(([r, x]) => batch.update(r, x));
    await batch.commit();
  }
  return writes.length;
}

export const branchBadge = (doc) => (branchesOn() ? (doc && doc.mode === "online" && !doc.branchId ? `<span class="badge branch-badge is-online"><i class="bi bi-camera-video"></i> ${t("online")}</span>` : `<span class="badge branch-badge"><i class="bi bi-geo-alt"></i> ${esc(branchName(branchOf(doc)))}</span>`) : "");

// شريط اختيار الفرع فوق (لو فيه أكتر من فرع متاح للمستخدم)
export function mountBranchSwitcher(slot, onChange) {
  if (!branchesOn() || !slot) return;
  const list = branchesFor(myBranchIds());
  if (list.length < 2) return;
  const cur = branchFilter();
  slot.innerHTML = `<label class="visually-hidden" for="branchPick">${t("branch")}</label>
    <select id="branchPick" class="form-select form-select-sm branch-pick"><option value="">${t(myBranchIds() ? "my_branches" : "all_branches")}</option>${list.map((b) => `<option value="${b.id}" ${b.id === cur ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select>`;
  slot.querySelector("select").addEventListener("change", (e) => { setBranchFilter(e.target.value); onChange(); });
}

// اختيار فرع في الفورمات (الفروع المسموحة بس)
export function branchOptions(sel, { allowNone = false, noneLabel = "" } = {}) {
  const list = branchesFor(myBranchIds());
  return `${allowNone ? `<option value="">${esc(noneLabel || "—")}</option>` : ""}${list.map((b) => `<option value="${b.id}" ${b.id === sel ? "selected" : ""}>${esc(b.name)}</option>`).join("")}`;
}

// ===== مواعيد القاعات =====
// حجوزات التأجير وقاعة الـ Workspace الثابتة (لو الموظف مالوش صلاحية يشوف الحجوزات بتتعدّى)
async function bookingConflicts(roomId, date, s, e, out) {
  try {
    const { loadRental } = await import("./rental.js?v=20261226155821");
    const c = await loadRental();
    if (c.workspaceOn && c.ws.mode === "room" && c.ws.roomId === roomId) out.push({ group: "Workspace", start: c.openTime, end: c.closeTime });
    if (!c.roomsOn) return;
    const snap = await fs.getDocs(fs.query(col("roomBookings"), fs.where("roomId", "==", roomId), fs.where("date", "==", date)));
    snap.docs.forEach((d) => {
      const x = d.data();
      if (x.deleted || x.status === "cancelled") return;
      const a = toMin(x.start), b = toMin(x.end);
      if (a < e && s < b) out.push({ group: `${x.code} ${x.clientName || ""}`.trim(), start: x.start, end: x.end });
    });
  } catch (err) { /* مفيش صلاحية على الحجوزات */ }
}
export const toMin = (hm) => { if (!hm) return null; const [h, m] = String(hm).split(":").map(Number); return h * 60 + (m || 0); };
export const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
// محاضرات في نفس القاعة ونفس اليوم والوقت متداخل (بيرجع أول تعارض أو null)
export async function roomConflicts(roomId, date, start, end, { exceptSessionIds = [], exceptGroupId = "" } = {}) {
  if (!roomId || !date || !start || !end) return [];
  const groups = (await fs.getDocs(fs.query(col("groups"), fs.where("roomId", "==", roomId)))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => !g.deleted && g.id !== exceptGroupId);
  const s = toMin(start), e = toMin(end), out = [];
  if (!groups.length) { await bookingConflicts(roomId, date, s, e, out); return out; }
  const ses = await fs.getDocs(fs.query(col("sessions"), fs.where("date", "==", date)));
  ses.docs.forEach((d) => {
    const x = d.data();
    if (x.deleted || exceptSessionIds.includes(d.id)) return;
    const g = groups.find((y) => y.id === x.groupId);
    if (!g) return;
    const a = toMin(x.startTime || g.startTime), b = toMin(x.endTime || g.endTime);
    if (a != null && b != null && a < e && s < b) out.push({ group: g.code, start: fromMin(a), end: fromMin(b) });
  });
  await bookingConflicts(roomId, date, s, e, out);
  return out;
}

// قبل حفظ محاضرات في قاعة: لو فيه تعارض، أول ضغطة بتعرض التعارضات، والضغطة التانية بتحفظ برضه
// rows: [{date, startTime, endTime}]
export async function guardRoom(form, roomId, rowsToCheck, opts = {}) {
  if (!roomId || form.dataset.roomOk === "1") return;
  const found = [];
  for (const r of rowsToCheck) {
    const c = await roomConflicts(roomId, r.date, r.startTime, r.endTime, opts);
    c.forEach((x) => found.push(`${r.date}: ${x.group} (${x.start}–${x.end})`));
  }
  if (!found.length) return;
  form.dataset.roomOk = "1";
  const { UserError } = await import("./util.js?v=20261226155821");
  throw new UserError(`${t("room_busy")} ${roomName(roomId)}: ${found.slice(0, 6).join("، ")}${found.length > 6 ? "…" : ""}. ${t("room_busy_again")}`);
}
