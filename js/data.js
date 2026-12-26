import { db, fs } from "./firebase.js?v=20261226153854";

let S;
export const setSession = (s) => { S = s; };
export const session = () => S;
// المجموعة نفسها (للكتابة وعمل مستند جديد)
export const colRef = (name) => fs.collection(db, "tenants", S.tenant.id, name);
// الموظف المحصور في فروع معينة: قواعد Firebase مش هتسمح له يقرا غير طلاب ومجموعات فروعه،
// فكل قراءة للطلاب والمجموعات لازم يتحط عليها شرط الفرع (وإلا Firebase يرفض الطلب كله)
export const MAX_LIMITED_BRANCHES = 6;
export function limitedBranches() {
  const p = S && S.role === "employee" ? S.profile || {} : null;
  if (!p || p.allBranches !== false) return null;
  const ids = Array.isArray(p.branchIds) ? p.branchIds.slice(0, MAX_LIMITED_BRANCHES) : [];
  return ids.length ? ids : null;
}
export const col = (name) => {
  const c = colRef(name);
  const ids = limitedBranches();
  if (!ids) return c;
  if (name === "students") return fs.query(c, fs.where("branchIds", "array-contains-any", ids));
  // المجموعة الأونلاين من غير فرع (branchId = "") بتظهر لكل الفروع
  if (name === "groups") return fs.query(c, fs.where("branchId", "in", [...ids, ""]));
  return c;
};
export const ref = (name, id) => fs.doc(db, "tenants", S.tenant.id, name, id);
export const userRef = (uid) => fs.doc(db, "users", uid);

// رقم متسلسل لكل نوع
export async function nextNumber(entity) {
  const r = ref("counters", entity);
  return fs.runTransaction(db, async (tx) => {
    const snap = await tx.get(r);
    const next = (snap.exists() ? snap.data().n : 0) + 1;
    tx.set(r, { n: next });
    return next;
  });
}

// صيغة الأكواد (المدير بيغيّرها من الإعدادات)
export const DEFAULT_CODES = {
  students: { prefix: "STD", sep: "-", digits: 5 },
  courses: { prefix: "CRS", sep: "-", digits: 4 },
  instructors: { prefix: "INS", sep: "-", digits: 4 },
  employees: { prefix: "EMP", sep: "-", digits: 4 },
  groups: { prefix: "G", sep: "-", digits: 2 },
  clients: { prefix: "CL", sep: "-", digits: 4 },
  roomBookings: { prefix: "BK", sep: "-", digits: 5 },
  workspaceVisits: { prefix: "WS", sep: "-", digits: 5 }
};
let codeCfg = null;
export const resetCodeCache = () => { codeCfg = null; };
export async function codeFormat(entity) {
  if (!codeCfg) {
    try { const s = await fs.getDoc(ref("settings", "codes")); codeCfg = s.exists() ? s.data() : {}; } catch (e) { codeCfg = {}; }
  }
  return { ...DEFAULT_CODES[entity], ...(codeCfg[entity] || {}) };
}
export const formatCode = (f, n) => `${f.prefix}${f.sep}${String(n).padStart(Number(f.digits) || 1, "0")}`;
export async function nextEntityCode(entity) {
  const f = await codeFormat(entity);
  return formatCode(f, await nextNumber(entity));
}

// كود فريد متسلسل لكل نوع (STD-00001 ...)
export async function nextCode(entity, prefix, pad = 4) {
  const r = ref("counters", entity);
  const n = await fs.runTransaction(db, async (tx) => {
    const snap = await tx.get(r);
    const next = (snap.exists() ? snap.data().n : 0) + 1;
    tx.set(r, { n: next });
    return next;
  });
  return `${prefix}-${String(n).padStart(pad, "0")}`;
}

const plain = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));

export async function audit(action, entity, entityId, label, before = null, after = null) {
  try {
    await fs.addDoc(col("auditLog"), {
      action, entity, entityId, label: label || "",
      before: plain(before), after: plain(after),
      actorUid: S.user.uid, actorName: S.profile.name || S.user.email, actorType: S.role || "",
      at: fs.serverTimestamp()
    });
  } catch (e) { console.error("audit failed", e); }
}

export async function listActive(name, ...constraints) {
  const snap = await fs.getDocs(fs.query(col(name), ...constraints));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
}

export async function softDelete(name, id, label) {
  await fs.updateDoc(ref(name, id), { deleted: true, deletedAt: fs.serverTimestamp(), deletedBy: S.profile.name || S.user.email });
  await audit("delete", name, id, label);
}

export async function restore(name, id, label) {
  await fs.updateDoc(ref(name, id), { deleted: false, deletedAt: null, deletedBy: null });
  await audit("restore", name, id, label);
}

// المسح النهائي من السلة: بنحتفظ بنسخة 30 يوم في deletedArchive عشان لو اتمسح بالغلط
export async function purge(name, id, label) {
  const snap = await fs.getDoc(ref(name, id));
  if (snap.exists()) {
    const { pack } = await import("./backup.js?v=20261226153854");
    await fs.addDoc(colRef("deletedArchive"), {
      coll: name, docId: id, label: label || "", data: pack(snap.data()),
      deletedAt: fs.serverTimestamp(), deletedBy: S.profile.name || S.user.email, deletedByUid: S.user.uid
    });
  }
  await fs.deleteDoc(ref(name, id));
  await audit("purge", name, id, label);
}
