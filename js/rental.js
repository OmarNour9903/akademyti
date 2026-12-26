// تأجير القاعات والـ Workspace: الإعدادات، ومواعيد العمل، والجدول الزمني لكل قاعة، والتعارضات
// الجدول بيتعرض بالترتيب الزمني: فاضي ← محاضرة ← حجز ← فاضي، في حدود مواعيد عمل الأكاديمية (أو الفرع لو ليه مواعيد مختلفة)
import { fs } from "./firebase.js?v=20261226155821";
import { col, ref } from "./data.js?v=20261226155821";
import { toMin, fromMin } from "./branches.js?v=20261226155821";

export const DEFAULT_RENTAL = {
  roomsOn: false, workspaceOn: false, depositRequired: false, openTime: "09:00", closeTime: "22:00",
  ws: { mode: "floating", roomId: "", seats: 10, hourPrice: 0, dayPrice: 0 }
};
let cfg = null;
export async function loadRental(force = false) {
  if (cfg && !force) return cfg;
  const s = await fs.getDoc(ref("settings", "rental")).catch(() => null);
  const d = s && s.exists() ? s.data() : {};
  cfg = { ...DEFAULT_RENTAL, ...d, ws: { ...DEFAULT_RENTAL.ws, ...(d.ws || {}) } };
  return cfg;
}
export const resetRental = () => { cfg = null; };
export const rentalOn = () => !!(cfg && (cfg.roomsOn || cfg.workspaceOn));

// مواعيد العمل: الفرع لو ليه مواعيد خاصة، وإلا مواعيد الأكاديمية
export function hoursOf(branch, c = cfg || DEFAULT_RENTAL) {
  const own = branch && (branch.ownHours ?? (!!branch.openTime && (branch.openTime !== "09:00" || (branch.closeTime || "22:00") !== "22:00")));
  if (own && branch.openTime && branch.closeTime) return { open: branch.openTime, close: branch.closeTime };
  return { open: c.openTime || "09:00", close: c.closeTime || "22:00" };
}

// الساعات بين وقتين (بالكسور: ساعة ونص = 1.5)
export const hoursBetween = (a, b) => { const x = toMin(a), y = toMin(b); return x == null || y == null || y <= x ? 0 : Math.round(((y - x) / 60) * 100) / 100; };
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// الـ Workspace: بالساعات ومتعديش سعر اليوم
export function wsAmount(hours, ws) {
  const byHour = round2(hours * (Number(ws.hourPrice) || 0));
  const day = Number(ws.dayPrice) || 0;
  return day && byHour > day ? { amount: day, dayCap: true } : { amount: byHour, dayCap: false };
}

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);

// كل اللي شاغل القاعات في فترة: محاضرات + حجوزات (+ قاعة الـ Workspace الثابتة)
export async function busyBetween(from, to) {
  const [groups, sessions, bookings] = await Promise.all([
    fs.getDocs(col("groups")).then(rows).catch(() => []),
    fs.getDocs(fs.query(col("sessions"), fs.where("date", ">=", from), fs.where("date", "<=", to))).then(rows).catch(() => []),
    fs.getDocs(fs.query(col("roomBookings"), fs.where("date", ">=", from), fs.where("date", "<=", to))).then(rows).catch(() => [])
  ]);
  const gmap = Object.fromEntries(groups.map((g) => [g.id, g]));
  const ses = sessions.map((s) => {
    const g = gmap[s.groupId] || {};
    return { kind: "session", id: s.id, groupId: s.groupId, date: s.date, roomId: s.roomId || g.roomId || "", start: s.startTime || g.startTime || "", end: s.endTime || g.endTime || "",
      label: s.groupCode || g.code || "", sub: s.courseName || g.courseName || "" };
  });
  const bks = bookings.filter((b) => b.status !== "cancelled").map((b) => ({ kind: "booking", id: b.id, date: b.date, roomId: b.roomId, start: b.start, end: b.end,
    label: b.clientName || "", sub: b.purpose || "", code: b.code }));
  return [...ses, ...bks].filter((x) => x.roomId && toMin(x.start) != null && toMin(x.end) != null);
}

// يوم قاعة واحدة بالترتيب: الفترات الفاضية (ربع ساعة وأكتر) بين المشغول، في حدود مواعيد العمل
export function dayTimeline(items, open, close) {
  const o = toMin(open), c = toMin(close);
  const list = items.map((x) => ({ ...x, s: toMin(x.start), e: toMin(x.end) })).sort((a, b) => a.s - b.s || a.e - b.e);
  const out = [];
  let cur = o;
  list.forEach((x, i) => {
    if (x.s > cur && Math.min(x.s, c) - cur >= 15) out.push({ kind: "free", s: cur, e: Math.min(x.s, c) });
    const clash = list.some((y, j) => j !== i && y.s < x.e && x.s < y.e);
    out.push({ ...x, clash });
    cur = Math.max(cur, x.e);
  });
  if (c - cur >= 15) out.push({ kind: "free", s: cur, e: c });
  return out.map((x) => ({ ...x, startHm: fromMin(x.s), endHm: fromMin(x.e) }));
}

// تعارض في قاعة: محاضرات أو حجوزات تانية أو إن القاعة متخصصة للـ Workspace
export async function roomBusyAt(roomId, date, start, end, { exceptBookingIds = [] } = {}) {
  const c = await loadRental();
  const s = toMin(start), e = toMin(end), out = [];
  if (c.workspaceOn && c.ws.mode === "room" && c.ws.roomId === roomId) out.push({ label: "Workspace", start: c.openTime, end: c.closeTime });
  const items = await busyBetween(date, date);
  items.filter((x) => x.roomId === roomId && !(x.kind === "booking" && exceptBookingIds.includes(x.id)))
    .forEach((x) => { if (toMin(x.start) < e && s < toMin(x.end)) out.push({ label: x.kind === "booking" ? `${x.code || ""} ${x.label}`.trim() : x.label, start: x.start, end: x.end }); });
  return out;
}
