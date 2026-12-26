// النسخ الاحتياطية للأكاديمية: صورة كاملة من البيانات بتتحفظ في Firestore نفسه
// (مقسومة أجزاء عشان حد حجم المستند الواحد 1 ميجا). بتتعمل تلقائي مرة في اليوم لما المدير أو المالك يفتح،
// وبزرار من لوحة المالك. الاسترجاع من لوحة المالك بس.
// مش بتدخل في النسخة: سجل النشاط والإشعارات وصور إيصالات الدفع (حجمها كبير ومش بتتعدّل).
import { db, fs } from "./firebase.js?v=20261226171117";

export const BACKUP_COLLS = ["settings", "departments", "employees", "counters", "expenseCategories", "branches", "rooms",
  "courses", "groups", "students", "instructors", "enrollments", "payments", "transactions",
  "treasuries", "treasuryNames", "treasuryBalances", "paymentRequests", "sessions", "evaluations", "discipline", "content"];
export const USERS_KEY = "__users";
const PART = 200000; // حروف في الجزء الواحد (الحرف العربي لحد 3 بايت)
export const KEEP_AUTO = 7, KEEP_MANUAL = 10;
const DAY = 24 * 60 * 60 * 1000;

const tcol = (tid, c) => fs.collection(db, "tenants", tid, c);
const bdoc = (tid, bid) => fs.doc(db, "tenants", tid, "backups", bid);
const parts = (tid, bid) => fs.collection(db, "tenants", tid, "backups", bid, "parts");

// التواريخ بتتحفظ كـ {__ts: [ثواني، نانو]} وبترجع Timestamp تاني وقت الاسترجاع
export function pack(v) {
  if (v === undefined || v === null) return null;
  if (v instanceof fs.Timestamp || (v && typeof v.toMillis === "function" && "seconds" in v)) return { __ts: [v.seconds, v.nanoseconds || 0] };
  if (Array.isArray(v)) return v.map(pack);
  if (typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = pack(x); return o; }
  return v;
}
export function unpack(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(unpack);
  if (typeof v === "object") {
    if (Array.isArray(v.__ts)) return fs.Timestamp.fromDate(new Date(v.__ts[0] * 1000 + Math.floor(v.__ts[1] / 1e6)));
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = unpack(x); return o;
  }
  return v;
}

async function collect(tid, onStep) {
  const data = {}, counts = {};
  for (const c of BACKUP_COLLS) {
    if (onStep) onStep(c);
    const snap = await fs.getDocs(tcol(tid, c)).catch(() => ({ docs: [], size: 0 }));
    data[c] = Object.fromEntries(snap.docs.map((d) => [d.id, pack(d.data())]));
    counts[c] = snap.docs.length;
  }
  // حسابات الدخول (المدير والموظفين والطلاب والمحاضرين): بيانات الربط بس، مش كلمات المرور
  const us = await fs.getDocs(fs.query(fs.collection(db, "users"), fs.where("tenantId", "==", tid))).catch(() => ({ docs: [] }));
  data[USERS_KEY] = Object.fromEntries(us.docs.map((d) => [d.id, pack(d.data())]));
  counts[USERS_KEY] = us.docs.length;
  return { data, counts };
}

export async function makeBackup(tid, { kind = "manual", by = "", onStep, withPayload = false } = {}) {
  const { data, counts } = await collect(tid, onStep);
  const json = JSON.stringify({ v: 1, tenantId: tid, at: new Date().toISOString(), data });
  const ref = fs.doc(tcol(tid, "backups"));
  const n = Math.max(1, Math.ceil(json.length / PART));
  for (let i = 0; i < n; i++) await fs.setDoc(fs.doc(parts(tid, ref.id), String(i).padStart(3, "0")), { i, d: json.slice(i * PART, (i + 1) * PART) });
  // المستند الأساسي آخر حاجة: لو النسخة وقفت في النص مش هتظهر في القايمة
  await fs.setDoc(ref, { kind, by, createdAt: fs.serverTimestamp(), parts: n, size: json.length, counts });
  await fs.updateDoc(fs.doc(db, "tenants", tid), { lastBackupAt: fs.serverTimestamp() }).catch(() => {});
  return withPayload ? { id: ref.id, json } : ref.id;
}

export async function listBackups(tid) {
  const snap = await fs.getDocs(fs.query(tcol(tid, "backups"), fs.orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function loadBackup(tid, bid) {
  const snap = await fs.getDocs(fs.query(parts(tid, bid), fs.orderBy("i")));
  return JSON.parse(snap.docs.map((d) => d.data().d).join(""));
}

async function removeBackup(tid, bid) {
  const ps = await fs.getDocs(parts(tid, bid));
  for (const d of ps.docs) await fs.deleteDoc(d.ref);
  await fs.deleteDoc(bdoc(tid, bid));
}
export const deleteBackup = removeBackup;

// بنحتفظ بآخر 7 نسخ تلقائية وآخر 10 يدوية. المدير مش بيقدر يمسح نسخة عمرها أقل من 7 أيام (القواعد مانعة)
export async function pruneBackups(tid, { owner = false } = {}) {
  const list = await listBackups(tid);
  const old = (x) => owner || (x.createdAt && x.createdAt.toMillis && Date.now() - x.createdAt.toMillis() > 7 * DAY + 60000);
  const auto = list.filter((x) => x.kind === "auto"), manual = list.filter((x) => x.kind !== "auto");
  const drop = [...auto.slice(KEEP_AUTO), ...(owner ? manual.slice(KEEP_MANUAL) : [])].filter(old);
  for (const x of drop) await removeBackup(tid, x.id).catch((e) => console.error("prune", e));
  return drop.length;
}

// محتاجة نسخة تلقائية النهارده؟
export const backupDue = (lastBackupAt) => !lastBackupAt || !lastBackupAt.toMillis || Date.now() - lastBackupAt.toMillis() > 20 * 60 * 60 * 1000;
// حصل أي تعديل في الأكاديمية من آخر نسخة؟ (من سجل النشاط). يوم من غير شغل = مفيش نسخة جديدة
export async function changedSince(tid, lastBackupAt) {
  if (!lastBackupAt) return true;
  const s = await fs.getDocs(fs.query(tcol(tid, "auditLog"), fs.where("at", ">", lastBackupAt), fs.limit(1))).catch(() => null);
  return !s || !s.empty;
}
// النسخة التلقائية: مرة في اليوم بالكتير، وبس لو فيه تعديلات
export async function autoBackupIfNeeded(tid, lastBackupAt, by) {
  if (!backupDue(lastBackupAt)) return false;
  if (!(await changedSince(tid, lastBackupAt))) return false;
  await makeBackup(tid, { kind: "auto", by });
  return true;
}

// ===== الاسترجاع (المالك بس) =====
async function writeAll(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    const b = fs.writeBatch(db);
    writes.slice(i, i + 400).forEach(([op, r, x]) => (op === "del" ? b.delete(r) : b.set(r, x)));
    await b.commit();
  }
}

// يرجّع مستندات معينة من جزء واحد (اللي اتمسحت أو اتغيرت) من غير ما يلمس الباقي
export async function restoreDocs(tid, payload, coll, ids) {
  const src = payload.data[coll] || {};
  const r = coll === USERS_KEY ? (id) => fs.doc(db, "users", id) : (id) => fs.doc(db, "tenants", tid, coll, id);
  await writeAll(ids.filter((id) => src[id]).map((id) => ["set", r(id), unpack(src[id])]));
  return ids.length;
}

// يرجّع الأكاديمية كلها زي ما كانت وقت النسخة: اللي اتضاف بعدها بيتمسح (ما عدا حسابات الدخول)
export async function restoreFull(tid, payload, onStep) {
  for (const c of BACKUP_COLLS) {
    if (onStep) onStep(c);
    const src = payload.data[c] || {};
    const cur = await fs.getDocs(tcol(tid, c));
    const writes = cur.docs.filter((d) => !src[d.id]).map((d) => ["del", d.ref]);
    Object.entries(src).forEach(([id, x]) => writes.push(["set", fs.doc(db, "tenants", tid, c, id), unpack(x)]));
    await writeAll(writes);
  }
  if (onStep) onStep(USERS_KEY);
  const users = payload.data[USERS_KEY] || {};
  await writeAll(Object.entries(users).map(([id, x]) => ["set", fs.doc(db, "users", id), unpack(x)]));
}

// مقارنة من غير ما ترتيب الحقول يفرق
const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v));

// الفرق بين النسخة والبيانات الحالية لجزء واحد: اللي اتمسح واللي اتغير
export async function diffColl(tid, payload, coll) {
  const src = payload.data[coll] || {};
  const cur = coll === USERS_KEY
    ? await fs.getDocs(fs.query(fs.collection(db, "users"), fs.where("tenantId", "==", tid)))
    : await fs.getDocs(tcol(tid, coll));
  const now = Object.fromEntries(cur.docs.map((d) => [d.id, canon(pack(d.data()))]));
  const missing = [], changed = [];
  Object.entries(src).forEach(([id, x]) => {
    if (!(id in now)) missing.push(id);
    else if (now[id] !== canon(x)) changed.push(id);
  });
  const added = Object.keys(now).filter((id) => !src[id]);
  return { missing, changed, added };
}

// اسم مفهوم لمستند من النسخة
export function docLabel(x) {
  if (!x) return "";
  return [x.code, x.name || x.title || x.courseName || x.studentName || "", x.date || ""].filter(Boolean).join(" — ");
}
