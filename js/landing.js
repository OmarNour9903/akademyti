// الصفحة الرئيسية: شرح السيستم + الدخول على النسخة التجريبية بعين أي دور
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261226171117";

const WA = "201147420383";
// كل دور بيدخل على حسابه في الأكاديمية التجريبية (js/demo/seed.js)
const DEMO_USERS = { admin: "u_admin", reception: "u_emp1", accountant: "u_emp2", academic: "u_emp3", instructor: "u_ins1", student: "u_stu1" };
const ROLES = {
  admin: { items: ["lp_ra1", "lp_ra2", "lp_ra3", "lp_ra4"], demo: "admin" },
  reception: { items: ["lp_rr1", "lp_rr2", "lp_rr3", "lp_rr4"], demo: "reception" },
  accountant: { items: ["lp_rc1", "lp_rc2", "lp_rc3", "lp_rc4"], demo: "accountant" },
  instructor: { items: ["lp_ri1", "lp_ri2", "lp_ri3"], demo: "instructor" },
  student: { items: ["lp_rs1", "lp_rs2", "lp_rs3", "lp_rs4"], demo: "student" }
};
let role = "admin";

function startDemo(who, go) {
  try {
    ["akd_demo_db", "akd_demo_hello", "viewAs"].forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.setItem("akd_demo", "1");
    sessionStorage.setItem("akd_demo_uid", DEMO_USERS[who] || DEMO_USERS.admin);
  } catch (e) { alert(t("err_demo_storage")); return; }
  location.href = who === "instructor" || who === "student" ? "portal.html#home" : `app.html#${go || "dashboard"}`;
}

function drawRole() {
  const r = ROLES[role];
  document.querySelectorAll("[data-role]").forEach((b) => { const on = b.dataset.role === role; b.classList.toggle("active", on); b.setAttribute("aria-selected", on); });
  const panel = document.getElementById("rolePanel");
  panel.replaceChildren();
  const ul = document.createElement("ul");
  ul.className = "lp-role-list";
  r.items.forEach((k) => { const li = document.createElement("li"); li.textContent = t(k); ul.appendChild(li); });
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-brand";
  btn.innerHTML = `<i class="bi bi-eye"></i> `;
  btn.append(document.createTextNode(`${t("lp_try_as")} ${t("lp_r_" + role)}`));
  btn.addEventListener("click", () => startDemo(r.demo));
  panel.append(ul, btn);
}

function render() {
  applyI18n();
  document.title = `${t("brand")} | ${t("tagline")}`;
  const link = `https://wa.me/${WA}?text=${encodeURIComponent(t("lp_wa_msg"))}`;
  ["waTop", "waBottom", "waFoot"].forEach((id) => { const a = document.getElementById(id); if (a) a.href = link; });
  drawRole();
}

document.getElementById("langBtn").addEventListener("click", () => { toggleLang(); render(); });
document.querySelectorAll("[data-role]").forEach((b) => b.addEventListener("click", () => { role = b.dataset.role; drawRole(); }));
document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => startDemo(b.dataset.demo, b.dataset.demoGo)));
render();
