import "./update-check.js?v=20261230190627";
import { auth, authMod, DEMO } from "./firebase.js?v=20261230190627";
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261230190627";
import { loadSession, homeFor } from "./session.js?v=20261230190627";

applyI18n();
let lastAlert = null;
document.getElementById("langBtn").addEventListener("click", () => { toggleLang(); if (lastAlert) showAlert(lastAlert.key, lastAlert.type); });

const alertBox = document.getElementById("alertBox");
function showAlert(key, type = "danger") {
  lastAlert = { key, type };
  alertBox.className = `alert alert-${type}`;
  alertBox.textContent = t(key);
}

const params = new URLSearchParams(location.search);
if (params.get("e")) showAlert("err_" + params.get("e"));

let busy = false;
authMod.onAuthStateChanged(auth, async (user) => {
  if (!user || busy) return;
  try { location.replace(homeFor((await loadSession(user)).role)); } catch (e) { /* stay on login */ }
});

// حد للمحاولات الغلط من نفس المتصفح: بعد 5 محاولات، انتظار بيزيد (30 ث، دقيقة، دقيقتين... لحد 15 دقيقة)
// (Firebase نفسه كمان بيقفل الحساب مؤقتاً لو المحاولات كترت: auth/too-many-requests)
const LOCK_KEY = "akd_login_fails";
const fails = () => { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || "{}"); } catch (e) { return {}; } };
const saveFails = (o) => { try { localStorage.setItem(LOCK_KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } };
function lockedFor() { const f = fails(); return f.until && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0; }
function noteFail() {
  const f = fails(); const n = (f.n || 0) + 1;
  const wait = n >= 5 ? Math.min(900, 30 * 2 ** (n - 5)) : 0;
  saveFails({ n, until: wait ? Date.now() + wait * 1000 : 0 });
}

document.getElementById("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = document.getElementById("loginBtn");
  const wait = lockedFor();
  if (wait) { showAlert("err_login_locked"); alertBox.textContent = t("err_login_locked").replace("{s}", wait); return; }
  btn.disabled = true; busy = true;
  try {
    const email = document.getElementById("email").value.trim();
    const pass = document.getElementById("password").value;
    const cred = await authMod.signInWithEmailAndPassword(auth, email, pass);
    saveFails({});
    const s = await loadSession(cred.user);
    location.replace(homeFor(s.role));
  } catch (e) {
    await authMod.signOut(auth).catch(() => {});
    if (e.code === "auth/too-many-requests") { showAlert("err_too_many"); return; }
    if (e.code && e.code.startsWith("auth/")) noteFail();
    const code = ["no_account", "inactive", "expired"].includes(e.message) ? "err_" + e.message
      : (e.code && e.code.startsWith("auth/")) ? "err_login" : "err_generic";
    showAlert(code);
  } finally {
    btn.disabled = false; busy = false;
  }
});

// الدخول بجوجل: للي الأكاديمية عاملة له حساب بنفس الإيميل بس
document.getElementById("googleBtn").addEventListener("click", async () => {
  if (DEMO) return;
  const btn = document.getElementById("googleBtn");
  btn.disabled = true; busy = true;
  try {
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    let cred;
    try { cred = await authMod.signInWithPopup(auth, provider); }
    catch (e) {
      if (e.code === "auth/popup-blocked") { await authMod.signInWithRedirect(auth, provider); return; }
      throw e;
    }
    const s = await loadSession(cred.user);
    location.replace(homeFor(s.role));
  } catch (e) {
    await authMod.signOut(auth).catch(() => {});
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") { /* قفل النافذة */ }
    else showAlert(e.message === "no_account" ? "err_google_no_account" : e.message === "inactive" ? "err_inactive" : e.message === "expired" ? "err_expired"
      : e.code === "auth/account-exists-with-different-credential" ? "err_google_use_password"
      : e.code === "auth/operation-not-allowed" || e.code === "auth/unauthorized-domain" ? "err_google_off" : "err_generic");
  } finally {
    btn.disabled = false; busy = false;
  }
});

// وضع التجربة: أكاديمية تجريبية جوه المتصفح، بتبدأ جديدة كل مرة
document.getElementById("demoBtn").addEventListener("click", () => {
  try {
    ["akd_demo_db", "akd_demo_hello", "viewAs"].forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.setItem("akd_demo", "1");
    sessionStorage.setItem("akd_demo_uid", "u_admin");
  } catch (e) { showAlert("err_demo_storage"); return; }
  location.href = "app.html#dashboard";
});

document.getElementById("forgotBtn").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  if (!email) { showAlert("enter_email_first", "warning"); return; }
  try {
    await authMod.sendPasswordResetEmail(auth, email);
  } catch (e) { /* لا نكشف إن كان الإيميل موجود */ }
  showAlert("reset_sent", "success");
});
