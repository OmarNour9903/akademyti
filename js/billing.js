// فوترة المنصة: الأكاديمية بتدفع كل شهر على أعلى عدد طلاب نشطين وصلتله خلال الدورة.
// الطالب النشط = عنده اشتراك نشط في مجموعة "مفتوحة للتسجيل" أو "شغالة" (مش من حالة الطالب اليدوية)، وبيتعد مرة واحدة.
// العدد بيتحسب من جهاز المالك (كل يوم لما يفتح لوحته) ومن جهاز مدير الأكاديمية (كل ما يفتح السيستم).
// القواعد بتسمح للقمة تزيد بس، فمحدش يقدر ينزّلها.
import { db, fs } from "./firebase.js?v=20261226155821";

const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (iso) => new Date(`${iso}T00:00:00`);
const addDays = (iso, n) => { const d = parse(iso); d.setDate(d.getDate() + n); return isoDay(d); };
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
export const todayIso = () => isoDay(new Date());

// نهاية الدورة: اليوم اللي قبل يوم التفعيل في الشهر اللي بعده (لو الشهر أقصر = آخر يوم فيه)
// مثال: تفعيل 14/1 → الدورة 14/1 لـ 13/2. تفعيل 31/1 → 31/1 لـ 28/2 (أو 29).
export function cycleEnd(startIso, anchorDay) {
  const s = parse(startIso);
  for (let k = 0; k < 3; k++) {
    const y = s.getFullYear(), m = s.getMonth() + k;
    const ny = y + Math.floor(m / 12), nm = ((m % 12) + 12) % 12;
    const day = anchorDay === 1 ? lastDay(ny, nm) : Math.min(anchorDay - 1, lastDay(ny, nm));
    const c = isoDay(new Date(ny, nm, day));
    // أقل دورة أسبوع (لو المالك مد دورة قبلها، الدورة اللي بعدها متطلعش يوم أو اتنين)
    if (c >= addDays(startIso, 7)) return c;
  }
  return addDays(startIso, 30);
}

// كل الدورات من التفعيل لحد النهارده. المالك يقدر يمد نهاية أي دورة (overrides[بدايتها] = النهاية الجديدة)
export function cycles(billing, untilIso = todayIso()) {
  const out = [];
  if (!billing || !billing.activatedAt) return out;
  const anchor = Number(billing.activatedAt.slice(8, 10));
  let start = billing.activatedAt;
  for (let i = 0; i < 600 && start <= untilIso; i++) {
    const end = (billing.overrides || {})[start] || cycleEnd(start, anchor);
    out.push({ start, end });
    start = addDays(end, 1);
  }
  return out;
}
// الدورة اللي فيها النهارده. الأكاديمية المجانية (من غير فوترة) بتتحسب بالشهر العادي عشان القمة تبان
export function currentCycle(billing, day = todayIso()) {
  if (billing && billing.activatedAt) { const list = cycles(billing, day); return list[list.length - 1] || null; }
  const d = parse(day);
  return { start: isoDay(new Date(d.getFullYear(), d.getMonth(), 1)), end: isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

// المبلغ: أعلى عدد × سعر الطالب، ومش أقل من الحد الأدنى
export function amountFor(snap, peak) {
  if (!snap) return null;
  const price = Number(snap.pricePerStudent) || 0, min = Number(snap.minMonthly) || 0;
  const students = Math.round(peak * price * 100) / 100;
  return { students, min, total: Math.max(students, min), usedMin: min > students };
}

// ===== الباقات بالمدد: شهر / 6 شهور / سنة =====
// الأساسي (لحد عدد مشمولين) بيتدفع مقدم للمدة كلها. والطلاب الزيادة بيتحسبوا آخر كل شهر على أعلى عدد،
// بسعر طالب المدة، والفاتورة الشهرية (أساسي + زيادة) متعديش السقف.
export const DURATIONS = [1, 6, 12];
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const isV2 = (b) => !!(b && Array.isArray(b.terms) && b.terms.length);
export function monthAmount(term, peak) {
  if (!term) return null;
  const base = Number(term.base) || 0, ps = Number(term.perStudent) || 0, inc = Number(term.included) || 0, cap = Number(term.cap) || 0;
  const over = Math.max(0, (Number(peak) || 0) - inc);
  const raw = base + over * ps;
  const total = cap ? Math.min(raw, Math.max(cap, base)) : raw;
  return { base, over, raw: round2(raw), total: round2(total), overage: round2(total - base), capped: !!cap && raw > cap };
}
function cyclesN(billing, n) {
  const out = [];
  if (!billing || !billing.activatedAt) return out;
  const anchor = Number(billing.activatedAt.slice(8, 10));
  let start = billing.activatedAt;
  for (let i = 0; i < n && i < 1200; i++) {
    const end = (billing.overrides || {})[start] || cycleEnd(start, anchor);
    out.push({ start, end });
    start = addDays(end, 1);
  }
  return out;
}
// المدد بتواريخها: كل مدة = عدد دورات شهرية ورا بعض (gap = دورات فاتت من غير اشتراك قبل التجديد)
export function termsWithDates(billing) {
  if (!isV2(billing)) return [];
  const need = billing.terms.reduce((a, t) => a + (t.gap || 0) + t.months, 0);
  const cyc = cyclesN(billing, need);
  let idx = 0;
  return billing.terms.map((t, i) => {
    idx += t.gap || 0;
    const c = cyc.slice(idx, idx + t.months);
    const startIdx = idx;
    idx += t.months;
    return { ...t, index: i, startIdx, start: c[0].start, end: c[c.length - 1].end, cycles: c };
  });
}
export function termFor(billing, day = todayIso()) {
  return termsWithDates(billing).find((t) => t.start <= day && day <= t.end) || null;
}
// رقم الدورة اللي فيها يوم معيّن (من التفعيل)
export function cycleIndex(billing, day = todayIso()) {
  return Math.max(0, cycles(billing, day).length - 1);
}

const tdoc = (tid, ...p) => fs.doc(db, "tenantUsage", tid, ...p);
export async function loadAllCycleUsage(tid) {
  const s = await fs.getDocs(fs.collection(db, "tenantUsage", tid, "cycles")).catch(() => ({ docs: [] }));
  return Object.fromEntries(s.docs.map((d) => [d.id, d.data()]));
}
export const billingRef = (tid) => fs.doc(db, "tenantBilling", tid);
export async function loadBilling(tid) {
  const s = await fs.getDoc(billingRef(tid)).catch(() => null);
  return s && s.exists() ? s.data() : null;
}
export async function loadCycleUsage(tid, start) {
  const s = await fs.getDoc(tdoc(tid, "cycles", start)).catch(() => null);
  return s && s.exists() ? s.data() : null;
}

// العد الحالي للطلاب النشطين (المدير أو المالك بس، لأن الموظف ممكن يكون محصور في فروع)
export async function countActive(tid) {
  const [gs, es] = await Promise.all([
    fs.getDocs(fs.query(fs.collection(db, "tenants", tid, "groups"), fs.where("status", "in", ["open", "running"]))),
    fs.getDocs(fs.query(fs.collection(db, "tenants", tid, "enrollments"), fs.where("status", "==", "active")))
  ]);
  const live = new Set(gs.docs.filter((d) => !d.data().deleted).map((d) => d.id));
  const codes = new Map();
  es.docs.forEach((d) => { const e = d.data(); if (!e.deleted && live.has(e.groupId)) codes.set(e.studentId, e.studentCode || e.studentId); });
  return { count: codes.size, codes: [...codes.values()].sort() };
}

// تسجيل العد: لقطة النهارده (أعلى رقم في اليوم) + قمة الدورة (بتزيد بس)
export async function recordUsage(tid, { by = "app", billing } = {}) {
  const b = billing === undefined ? await loadBilling(tid) : billing;
  const { count, codes } = await countActive(tid);
  const day = todayIso(), cyc = currentCycle(b, day);
  const dRef = tdoc(tid, "days", day), cRef = tdoc(tid, "cycles", cyc.start);
  const [d, c] = await Promise.all([fs.getDoc(dRef).catch(() => null), fs.getDoc(cRef).catch(() => null)]);
  const now = fs.serverTimestamp();
  if (!d || !d.exists()) await fs.setDoc(dRef, { count, codes, by, at: now });
  else if (count > (d.data().count || 0)) await fs.setDoc(dRef, { count, codes, by, at: now });
  const old = c && c.exists() ? c.data() : null;
  if (!old) await fs.setDoc(cRef, { start: cyc.start, end: cyc.end, peak: count, peakDate: day, peakCodes: codes, current: count, currentAt: now });
  else if (count > (old.peak || 0)) await fs.updateDoc(cRef, { peak: count, peakDate: day, peakCodes: codes, current: count, currentAt: now, end: cyc.end });
  else await fs.updateDoc(cRef, { current: count, currentAt: now, end: cyc.end });
  return { count, cycle: cyc, peak: Math.max(count, old ? old.peak || 0 : 0), peakDate: old && old.peak >= count ? old.peakDate : day };
}
