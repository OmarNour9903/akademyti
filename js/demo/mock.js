// وضع التجربة: نسخة من Firestore و Auth شغالة جوه المتصفح بس
// كل زائر ليه نسخة لوحده (sessionStorage): بتفضل مع الريفريش، وبتتمسح لما يقفل الصفحة أو يخرج من التجربة.
// الشاشات بتكلمها بنفس أسماء دوال Firebase، فمفيش شاشة اتغيرت عشان التجربة.
import { seedDemo, DEMO_TENANT, SEED_VERSION } from "./seed.js?v=20261226153854";

const DB_KEY = "akd_demo_db", UID_KEY = "akd_demo_uid";
export const DEMO_KEYS = ["akd_demo", DB_KEY, UID_KEY, "viewAs", "akd_demo_hello"];

// ===== الوقت =====
export class Timestamp {
  constructor(ms) { this._ms = ms; this.seconds = Math.floor(ms / 1000); this.nanoseconds = (ms % 1000) * 1e6; }
  toDate() { return new Date(this._ms); }
  toMillis() { return this._ms; }
  static now() { return new Timestamp(Date.now()); }
  static fromDate(d) { return new Timestamp(d.getTime()); }
}

// ===== التخزين =====
let store = {};
function load() { try { store = JSON.parse(sessionStorage.getItem(DB_KEY) || "{}"); } catch (e) { store = {}; } }
function persist() {
  try { sessionStorage.setItem(DB_KEY, JSON.stringify(store)); }
  catch (e) { console.warn("demo storage full", e); }
}
load();
// نسخة جديدة لو مفيش بيانات، أو البيانات معمولة بنسخة أقدم من البيانات التجريبية
if (!Object.keys(store).length || (store["_meta/seed"] || {}).v !== SEED_VERSION) {
  store = seedDemo();
  store["_meta/seed"] = { v: SEED_VERSION };
  persist();
  try { const u = sessionStorage.getItem(UID_KEY); if (u && !store["users/" + u]) sessionStorage.setItem(UID_KEY, "u_admin"); sessionStorage.removeItem("viewAs"); } catch (e) { /* ignore */ }
}

// القيم بتتخزن JSON، والتاريخ بيتخزن { __ts: ms }
const toStore = (v) => {
  if (v instanceof Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (Array.isArray(v)) return v.map(toStore);
  if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = toStore(v[k]); return o; }
  return v;
};
const revive = (v) => {
  if (Array.isArray(v)) return v.map(revive);
  if (v && typeof v === "object") {
    if ("__ts" in v && Object.keys(v).length === 1) return new Timestamp(v.__ts);
    const o = {}; for (const k of Object.keys(v)) o[k] = revive(v[k]); return o;
  }
  return v;
};

// ===== المراجع =====
export const db = { __demo: true };
const rid = () => Array.from({ length: 20 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 62)]).join("");
const colRef = (path) => ({ type: "collection", path, id: path.split("/").pop() });
const docRef = (path) => { const parts = path.split("/"); return { type: "document", path, id: parts[parts.length - 1], parent: colRef(parts.slice(0, -1).join("/")) }; };

export function collection(parent, ...segs) {
  const base = parent && parent.path ? parent.path + "/" : "";
  return colRef(base + segs.join("/"));
}
export function doc(parent, ...segs) {
  if (parent && parent.type === "collection") return docRef(parent.path + "/" + (segs.length ? segs.join("/") : rid()));
  const base = parent && parent.path ? parent.path + "/" : "";
  return docRef(base + segs.join("/"));
}
export const getFirestore = () => db;

// ===== قيم خاصة =====
export const serverTimestamp = () => ({ __sv: "ts" });
export const increment = (n) => ({ __sv: "inc", n });
export const deleteField = () => ({ __sv: "del" });
export const arrayUnion = (...items) => ({ __sv: "union", items });
export const arrayRemove = (...items) => ({ __sv: "remove", items });

const getPath = (obj, f) => f.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const isSentinel = (v) => v && typeof v === "object" && v.__sv;
function resolve(v, old) {
  if (isSentinel(v)) {
    if (v.__sv === "ts") return { __ts: Date.now() };
    if (v.__sv === "inc") return (typeof old === "number" ? old : 0) + v.n;
    if (v.__sv === "union") { const a = Array.isArray(old) ? [...old] : []; v.items.forEach((x) => { if (!a.some((y) => JSON.stringify(y) === JSON.stringify(toStore(x)))) a.push(toStore(x)); }); return a; }
    if (v.__sv === "remove") return (Array.isArray(old) ? old : []).filter((y) => !v.items.some((x) => JSON.stringify(y) === JSON.stringify(toStore(x))));
  }
  if (v instanceof Timestamp || v instanceof Date) return toStore(v);
  if (Array.isArray(v)) return v.map((x) => resolve(x));
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) {
      if (v[k] === undefined) continue;
      if (isSentinel(v[k]) && v[k].__sv === "del") continue;
      o[k] = resolve(v[k], old && typeof old === "object" ? old[k] : undefined);
    }
    return o;
  }
  return v;
}
function setPath(obj, f, val) {
  const keys = f.split(".");
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) { if (!o[keys[i]] || typeof o[keys[i]] !== "object") o[keys[i]] = {}; o = o[keys[i]]; }
  const last = keys[keys.length - 1];
  if (isSentinel(val) && val.__sv === "del") delete o[last];
  else o[last] = resolve(val, o[last]);
}

class DemoError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

// عملية كتابة واحدة على نسخة من البيانات
function applyWrite(data, w) {
  const cur = data[w.path];
  if (w.op === "delete") { delete data[w.path]; return; }
  if (w.op === "set") {
    if (w.merge && cur) { const next = JSON.parse(JSON.stringify(cur)); for (const k of Object.keys(w.data)) setPath(next, k, w.data[k]); data[w.path] = next; }
    else data[w.path] = resolve(w.data, cur);
    return;
  }
  if (w.op === "update") {
    if (!cur) throw new DemoError("not-found", "No document to update: " + w.path);
    const next = JSON.parse(JSON.stringify(cur));
    for (const k of Object.keys(w.data)) setPath(next, k, w.data[k]);
    data[w.path] = next;
  }
}
const listeners = new Set();
function commit(writes) {
  const next = { ...store };
  for (const w of writes) applyWrite(next, w);
  store = next;
  persist();
  listeners.forEach((l) => { try { l(); } catch (e) { console.warn(e); } });
}

// ===== القراية =====
class DocSnap {
  constructor(path) { this.ref = docRef(path); this.id = this.ref.id; this._d = store[path]; }
  exists() { return this._d !== undefined; }
  data() { return this._d === undefined ? undefined : revive(JSON.parse(JSON.stringify(this._d))); }
  get(f) { return revive(getPath(this._d, f)); }
}
export async function getDoc(ref) { return new DocSnap(ref.path); }

export const where = (f, op, v) => ({ k: "where", f, op, v });
export const orderBy = (f, dir = "asc") => ({ k: "orderBy", f, dir });
export const limit = (n) => ({ k: "limit", n });
export const startAfter = (snap) => ({ k: "startAfter", snap });
export function query(base, ...cons) {
  const prev = base.type === "query" ? base : { type: "query", path: base.path, cons: [] };
  return { type: "query", path: prev.path, cons: [...prev.cons, ...cons.filter(Boolean)] };
}

// ترتيب القيم زي Firestore تقريبًا: null < boolean < رقم < تاريخ < نص
const rank = (v) => (v == null ? 0 : typeof v === "boolean" ? 1 : typeof v === "number" ? 2 : v && v.__ts != null ? 3 : typeof v === "string" ? 4 : 5);
const norm = (v) => (v && typeof v === "object" && v.__ts != null ? v.__ts : v);
function cmp(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  const x = norm(a), y = norm(b);
  if (typeof x === "object" || typeof y === "object") return JSON.stringify(x) < JSON.stringify(y) ? -1 : JSON.stringify(x) > JSON.stringify(y) ? 1 : 0;
  return x < y ? -1 : x > y ? 1 : 0;
}
const eq = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(toStore(b)));
function match(d, w) {
  const v = getPath(d, w.f);
  switch (w.op) {
    case "==": return v !== undefined && eq(v, w.v);
    case "!=": return v !== undefined && !eq(v, w.v);
    case "in": return v !== undefined && w.v.some((x) => eq(v, x));
    case "not-in": return v !== undefined && !w.v.some((x) => eq(v, x));
    case "array-contains": return Array.isArray(v) && v.some((x) => eq(x, w.v));
    case "array-contains-any": return Array.isArray(v) && v.some((x) => w.v.some((y) => eq(x, y)));
    default: {
      const t = toStore(w.v);
      if (v === undefined || rank(v) !== rank(t)) return false;
      const c = cmp(v, t);
      return w.op === "<" ? c < 0 : w.op === "<=" ? c <= 0 : w.op === ">" ? c > 0 : w.op === ">=" ? c >= 0 : false;
    }
  }
}
function run(q) {
  const base = q.path, depth = base.split("/").length + 1;
  const cons = q.cons || [];
  let rows = Object.keys(store).filter((p) => p.startsWith(base + "/") && p.split("/").length === depth).map((p) => ({ p, d: store[p] }));
  cons.filter((c) => c.k === "where").forEach((w) => { rows = rows.filter((r) => match(r.d, w)); });
  const orders = cons.filter((c) => c.k === "orderBy");
  orders.forEach((o) => { rows = rows.filter((r) => getPath(r.d, o.f) !== undefined); });
  const idOf = (p) => p.split("/").pop();
  rows.sort((a, b) => {
    for (const o of orders) { const c = cmp(getPath(a.d, o.f), getPath(b.d, o.f)); if (c) return o.dir === "desc" ? -c : c; }
    return idOf(a.p) < idOf(b.p) ? -1 : idOf(a.p) > idOf(b.p) ? 1 : 0;
  });
  const sa = cons.find((c) => c.k === "startAfter");
  if (sa && sa.snap) { const i = rows.findIndex((r) => r.p === sa.snap.ref.path); if (i >= 0) rows = rows.slice(i + 1); }
  const lim = cons.find((c) => c.k === "limit");
  if (lim) rows = rows.slice(0, lim.n);
  return rows.map((r) => r.p);
}
class QuerySnap {
  constructor(paths) { this.docs = paths.map((p) => new DocSnap(p)); this.size = this.docs.length; this.empty = !this.size; }
  forEach(fn) { this.docs.forEach(fn); }
}
const asQuery = (q) => (q.type === "query" ? q : { type: "query", path: q.path, cons: [] });
export async function getDocs(q) { return new QuerySnap(run(asQuery(q))); }
export async function getCountFromServer(q) { const n = run({ ...asQuery(q), cons: asQuery(q).cons.filter((c) => c.k !== "limit") }).length; return { data: () => ({ count: n }) }; }
export function onSnapshot(q, next, error) {
  let alive = true;
  const fire = () => { if (!alive) return; try { next(q.type === "document" ? new DocSnap(q.path) : new QuerySnap(run(asQuery(q)))); } catch (e) { error && error(e); } };
  setTimeout(fire, 0);
  listeners.add(fire);
  return () => { alive = false; listeners.delete(fire); };
}

// ===== الكتابة =====
export async function setDoc(ref, data, opts = {}) { commit([{ op: "set", path: ref.path, data, merge: !!opts.merge }]); }
export async function updateDoc(ref, data) { commit([{ op: "update", path: ref.path, data }]); }
export async function deleteDoc(ref) { commit([{ op: "delete", path: ref.path }]); }
export async function addDoc(col, data) { const r = doc(col); commit([{ op: "set", path: r.path, data }]); return r; }
export function writeBatch() {
  const writes = [];
  return {
    set(ref, data, opts = {}) { writes.push({ op: "set", path: ref.path, data, merge: !!opts.merge }); return this; },
    update(ref, data) { writes.push({ op: "update", path: ref.path, data }); return this; },
    delete(ref) { writes.push({ op: "delete", path: ref.path }); return this; },
    async commit() { commit(writes); }
  };
}
export async function runTransaction(_db, fn) {
  const writes = [];
  const tx = {
    get: async (ref) => new DocSnap(ref.path),
    set(ref, data, opts = {}) { writes.push({ op: "set", path: ref.path, data, merge: !!opts.merge }); return tx; },
    update(ref, data) { writes.push({ op: "update", path: ref.path, data }); return tx; },
    delete(ref) { writes.push({ op: "delete", path: ref.path }); return tx; }
  };
  const out = await fn(tx);
  commit(writes);
  return out;
}

export const fs = {
  Timestamp, collection, doc, getFirestore, serverTimestamp, increment, deleteField, arrayUnion, arrayRemove,
  getDoc, getDocs, getCountFromServer, onSnapshot, query, where, orderBy, limit, startAfter,
  setDoc, updateDoc, deleteDoc, addDoc, writeBatch, runTransaction
};

// ===== الدخول =====
// الزائر بيبقى "داخل" بحساب الدور اللي اختاره، ومفيش باسوردات خالص
const userOf = (uid) => { const d = store[`users/${uid}`]; return d ? { uid, email: d.email || `${uid}@demo.akademyti`, displayName: d.name } : null; };
const currentUid = () => { try { return sessionStorage.getItem(UID_KEY) || ""; } catch (e) { return ""; } };
export const auth = { get currentUser() { return userOf(currentUid()); } };
const notInDemo = async () => { const { UserError } = await import("../util.js?v=20261226153854"); throw new UserError("demo_disabled"); };

export const authMod = {
  getAuth: () => auth,
  onAuthStateChanged(_a, cb) { setTimeout(() => cb(auth.currentUser), 0); return () => {}; },
  // الخروج في وضع التجربة = الخروج من التجربة كلها والبيانات ترجع لأصلها
  async signOut() { exitDemo(false); },
  signInWithEmailAndPassword: notInDemo,
  createUserWithEmailAndPassword: notInDemo,
  sendPasswordResetEmail: notInDemo,
  verifyBeforeUpdateEmail: notInDemo,
  updatePassword: notInDemo,
  reauthenticateWithCredential: notInDemo,
  EmailAuthProvider: { credential: (email, password) => ({ email, password }) }
};

// حساب جديد (موظف، أو بوابة طالب/محاضر): بيتعمل جوه التجربة بس
export async function createAccount(email) {
  const used = Object.keys(store).some((p) => p.startsWith("users/") && (store[p].email || "").toLowerCase() === String(email || "").toLowerCase());
  if (used) throw new DemoError("auth/email-already-in-use");
  return "demo_" + rid().slice(0, 12);
}

// ===== التحكم في التجربة =====
export const demoTenant = () => DEMO_TENANT;
export function switchTo(uid) { try { sessionStorage.setItem(UID_KEY, uid); sessionStorage.removeItem("viewAs"); } catch (e) { /* ignore */ } }
export function listDemoUsers() {
  return Object.keys(store).filter((p) => p.startsWith("users/")).map((p) => ({ uid: p.slice(6), ...revive(store[p]) }))
    .filter((u) => u.tenantId === DEMO_TENANT && u.status === "active");
}
export function rawCollection(name) {
  const base = `tenants/${DEMO_TENANT}/${name}/`;
  return Object.keys(store).filter((p) => p.startsWith(base) && p.split("/").length === 4).map((p) => ({ id: p.split("/").pop(), ...revive(store[p]) }));
}
// طالب أو محاضر من غير حساب بوابة: بنعمله حساب جوه التجربة عشان الزائر يدخل بعينه
export function ensurePortalUser(type, person) {
  const found = listDemoUsers().find((u) => u.type === type && u.refId === person.id);
  if (found) return found.uid;
  const uid = `demo_${type}_${person.id}`;
  commit([{ op: "set", path: `users/${uid}`, data: { tenantId: DEMO_TENANT, type, refId: person.id, name: person.name, email: person.email || `${uid}@demo.akademyti`, status: "active", createdAt: { __sv: "ts" } } }]);
  return uid;
}
export function exitDemo(go = true) {
  try { DEMO_KEYS.forEach((k) => sessionStorage.removeItem(k)); } catch (e) { /* ignore */ }
  if (go) location.replace("index.html");
}
