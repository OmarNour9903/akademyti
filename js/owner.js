import "./update-check.js?v=20261129201111";
import { db, fs, createAccount } from "./firebase.js?v=20261129201111";
import { applyI18n, toggleLang, t, formatDate } from "./i18n.js?v=20261129201111";
import { requireSession, logout } from "./session.js?v=20261129201111";

applyI18n();
document.getElementById("langBtn").addEventListener("click", () => { toggleLang(); loadTenants(); });
document.getElementById("logoutBtn").addEventListener("click", logout);
await requireSession(["owner"]);

const alertBox = document.getElementById("alertBox");
const showAlert = (msg, type = "danger") => { alertBox.className = `alert alert-${type}`; alertBox.textContent = msg; };

async function loadTenants() {
  const rows = document.getElementById("tenantRows");
  const snap = await fs.getDocs(fs.query(fs.collection(db, "tenants"), fs.orderBy("createdAt", "desc")));
  rows.replaceChildren();
  if (snap.empty) {
    const tr = rows.insertRow(); const td = tr.insertCell(); td.colSpan = 5; td.className = "text-muted text-center"; td.textContent = t("no_academies");
    return;
  }
  snap.forEach((d) => {
    const x = d.data();
    const tr = rows.insertRow();
    tr.insertCell().textContent = x.name;
    tr.insertCell().textContent = x.adminEmail || "-";
    const st = tr.insertCell();
    const badge = document.createElement("span");
    badge.className = `badge ${x.status === "active" ? "text-bg-success" : "text-bg-secondary"}`;
    badge.textContent = t(x.status);
    st.appendChild(badge);
    tr.insertCell().textContent = formatDate(x.createdAt);
    const act = tr.insertCell();
    const btn = document.createElement("button");
    btn.className = "btn btn-sm btn-outline-secondary";
    btn.textContent = x.status === "active" ? t("suspend") : t("activate");
    btn.addEventListener("click", async () => {
      await fs.updateDoc(fs.doc(db, "tenants", d.id), { status: x.status === "active" ? "suspended" : "active" });
      loadTenants();
    });
    act.appendChild(btn);
    const wipe = document.createElement("button");
    wipe.className = "btn btn-sm btn-outline-danger btn-wide ms-1";
    wipe.innerHTML = `<i class="bi bi-eraser"></i> ${t("wipe_data")}`;
    wipe.addEventListener("click", () => openWipe(d.id, x));
    act.appendChild(wipe);
  });
}

// ===== تصفير بيانات أكاديمية (التجريبية) قبل الشغل الحقيقي =====
// بيمسح: الطلاب والمحاضرين والكورسات والمجموعات والمحاضرات والاشتراكات والفلوس وسجل النشاط والأكواد،
// وبيصفّر أرصدة الخزن. بيفضل: الإعدادات والأقسام والموظفين والخزن وبنود المصروفات وحسابات المدير والموظفين.
const WIPE = ["enrollments", "payments", "transactions", "paymentRequests", "paymentProofs", "sessions", "evaluations", "discipline", "content",
  "notifications", "groups", "courses", "students", "instructors", "auditLog", "counters"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function openWipe(tid, x) {
  const box = document.getElementById("wipeBox");
  box.classList.remove("d-none");
  box.innerHTML = `<div class="card card-soft p-4 wipe-card">
    <h2 class="h5 fw-bold text-danger mb-2"><i class="bi bi-exclamation-octagon"></i> ${t("wipe_title")}: ${esc(x.name)}</h2>
    <p class="mb-2">${t("wipe_explain")}</p>
    <p class="small text-muted mb-3">${t("wipe_keeps")}</p>
    <div id="wipeCounts" class="wipe-counts mb-3"><div class="spinner-border spinner-border-sm"></div></div>
    <label class="form-label" for="wipeName">${t("wipe_type_name")} <b>${esc(x.name)}</b></label>
    <input id="wipeName" class="form-control mb-3" autocomplete="off">
    <div class="d-flex flex-wrap gap-2 align-items-center">
      <button type="button" class="btn btn-danger btn-wide" id="wipeGo" disabled><i class="bi bi-eraser"></i> ${t("wipe_go")}</button>
      <button type="button" class="btn btn-light btn-wide" id="wipeCancel">${t("cancel")}</button>
      <span id="wipeStatus" class="small" role="status"></span>
    </div></div>`;
  box.scrollIntoView({ behavior: "smooth", block: "start" });
  const coll = (c) => fs.collection(db, "tenants", tid, c);
  const portalUsers = fs.query(fs.collection(db, "users"), fs.where("tenantId", "==", tid), fs.where("type", "in", ["student", "instructor"]));
  const counts = await Promise.all([...WIPE.map((c) => fs.getCountFromServer(coll(c)).then((s) => s.data().count).catch(() => "?")),
    fs.getCountFromServer(portalUsers).then((s) => s.data().count).catch(() => "?")]);
  box.querySelector("#wipeCounts").innerHTML = [...WIPE.map((c, i) => [t("wc_" + c), counts[i]]), [t("wc_portal_users"), counts[WIPE.length]]]
    .filter(([, n]) => n !== 0).map(([l, n]) => `<span>${esc(l)}: <b>${n}</b></span>`).join("") || `<span class="text-muted">${t("wipe_empty")}</span>`;
  const input = box.querySelector("#wipeName"), go = box.querySelector("#wipeGo"), status = box.querySelector("#wipeStatus");
  input.addEventListener("input", () => { go.disabled = input.value.trim() !== x.name; });
  box.querySelector("#wipeCancel").addEventListener("click", () => { box.classList.add("d-none"); box.innerHTML = ""; });
  go.addEventListener("click", async () => {
    go.disabled = true; input.disabled = true;
    const delAll = async (q) => {
      for (;;) {
        const snap = await fs.getDocs(fs.query(q, fs.limit(300)));
        if (snap.empty) return;
        const b = fs.writeBatch(db);
        snap.docs.forEach((d) => b.delete(d.ref));
        await b.commit();
      }
    };
    try {
      for (const c of WIPE) { status.textContent = `${t("wipe_progress")} ${t("wc_" + c)}…`; await delAll(coll(c)); }
      status.textContent = `${t("wipe_progress")} ${t("wc_portal_users")}…`;
      await delAll(portalUsers);
      status.textContent = t("wipe_balances");
      const bals = await fs.getDocs(coll("treasuryBalances"));
      if (!bals.empty) { const b = fs.writeBatch(db); bals.docs.forEach((d) => b.update(d.ref, { balance: 0 })); await b.commit(); }
      await fs.updateDoc(fs.doc(db, "tenants", tid), { dataResetAt: fs.serverTimestamp() });
      status.className = "small text-success fw-semibold";
      status.textContent = t("wipe_done");
    } catch (e) {
      console.error(e);
      status.className = "small text-danger";
      status.textContent = `${t("err_generic")} (${e.code || e.message})`;
      go.disabled = false; input.disabled = false;
    }
  });
}

document.getElementById("tenantForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = document.getElementById("createBtn");
  const name = document.getElementById("tName").value.trim();
  const adminName = document.getElementById("aName").value.trim();
  const adminEmail = document.getElementById("aEmail").value.trim().toLowerCase();
  const pass = document.getElementById("aPass").value;
  if (!name || !adminName || !adminEmail || pass.length < 6) { showAlert(t("err_generic"), "warning"); return; }
  btn.disabled = true;
  try {
    const uid = await createAccount(adminEmail, pass);
    const tenantRef = fs.doc(fs.collection(db, "tenants"));
    const batch = fs.writeBatch(db);
    batch.set(tenantRef, { name, status: "active", adminUid: uid, adminEmail, plan: "founder", createdAt: fs.serverTimestamp() });
    batch.set(fs.doc(db, "users", uid), { tenantId: tenantRef.id, type: "admin", name: adminName, email: adminEmail, status: "active", createdAt: fs.serverTimestamp() });
    batch.set(fs.doc(db, "tenants", tenantRef.id, "settings", "general"), { name, lang: "ar", createdAt: fs.serverTimestamp() });
    await batch.commit();
    ev.target.reset();
    showAlert(t("created_ok"), "success");
    loadTenants();
  } catch (e) {
    console.error(e);
    showAlert(e.code === "auth/email-already-in-use" ? "الإيميل ده مستخدم قبل كده." : t("err_generic"));
  } finally {
    btn.disabled = false;
  }
});

loadTenants();
