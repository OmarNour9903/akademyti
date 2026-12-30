import "./update-check.js?v=20261230190627";
import { applyI18n, toggleLang, t } from "./i18n.js?v=20261230190627";
import { requireSession, logout } from "./session.js?v=20261230190627";
import { setSession } from "./data.js?v=20261230190627";
import { can } from "./perms.js?v=20261230190627";
import { applyPreview, openPicker, exitPreview } from "./viewas.js?v=20261230190627";
import { setPreviewMode, toast, autoTitles, esc } from "./util.js?v=20261230190627";
import { DEMO } from "./firebase.js?v=20261230190627";

autoTitles();

applyI18n();
document.getElementById("logoutBtn").addEventListener("click", logout);
const sidebarEl = document.getElementById("sidebar");
const backdrop = document.getElementById("sidebarBackdrop");
const toggleSidebar = (open) => { sidebarEl.classList.toggle("open", open); backdrop.classList.toggle("show", open); };
document.getElementById("moreBtn").addEventListener("click", () => toggleSidebar(!sidebarEl.classList.contains("open")));
backdrop.addEventListener("click", () => toggleSidebar(false));

// الجداول: كل خلية بتاخد اسم العمود عشان تتعرض ككروت على الموبايل
function labelTables(scope) {
  scope.querySelectorAll("table.table:not(.perm-table):not(.no-stack)").forEach((tb) => {
    const heads = [...tb.querySelectorAll(":scope > thead th")].map((th) => th.textContent.trim());
    if (!heads.length) return;
    tb.classList.add("stackable");
    tb.querySelectorAll(":scope > tbody > tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.hasAttribute("data-label")) td.setAttribute("data-label", heads[i] || ""); }));
  });
}
new MutationObserver(() => { labelTables(document.getElementById("viewRoot")); labelTables(document.getElementById("appModalBody")); })
  .observe(document.body, { childList: true, subtree: true });

const session = await requireSession(["admin", "employee"]);
setSession(session);
if (DEMO) import("./demo/bar.js?v=20261230190627").then((m) => m.mountDemoBar(session));
const realAdmin = session.role === "admin";
const preview = applyPreview(session);
const isAdmin = session.role === "admin";
if (preview) {
  setPreviewMode(true);
  const bar = document.getElementById("previewBar");
  bar.querySelector("#previewName").textContent = preview.name;
  bar.classList.remove("d-none");
  bar.querySelector("#exitPreview").addEventListener("click", exitPreview);
}
const viewAsBtn = document.getElementById("viewAsBtn");
viewAsBtn.classList.toggle("d-none", !realAdmin);
viewAsBtn.addEventListener("click", () => (preview ? exitPreview() : openPicker(session)));
window.addEventListener("unhandledrejection", (e) => { if (e.reason && e.reason.userMessage) toast(e.reason.userMessage, "warning"); });
document.getElementById("tenantName").textContent = session.tenant.name;
document.getElementById("userName").textContent = session.profile.name;
document.getElementById("userInitial").textContent = (session.profile.name || "?").trim().charAt(0);
document.getElementById("roleBadge").textContent = preview ? t("previewing") : t(isAdmin ? "role_admin" : "role_employee");

const views = {
  dashboard: { load: () => import("./views/dashboard.js?v=20261230190627") },
  courses: { perm: "courses", load: () => import("./views/courses.js?v=20261230190627") },
  course: { perm: "courses", load: () => import("./views/courses.js?v=20261230190627"), detail: true },
  groups: { perm: "groups", load: () => import("./views/groups.js?v=20261230190627") },
  group: { perm: "groups", load: () => import("./views/groups.js?v=20261230190627"), detail: true },
  students: { perm: "students", load: () => import("./views/students.js?v=20261230190627") },
  student: { perm: "students", load: () => import("./views/students.js?v=20261230190627"), detail: true },
  instructors: { perm: "instructors", load: () => import("./views/instructors.js?v=20261230190627") },
  instructor: { perm: "instructors", load: () => import("./views/instructors.js?v=20261230190627"), detail: true },
  departments: { admin: true, load: () => import("./views/departments.js?v=20261230190627") },
  employees: { admin: true, load: () => import("./views/employees.js?v=20261230190627") },
  audit: { perm: "auditLog", load: () => import("./views/audit.js?v=20261230190627") },
  finance: { load: () => import("./views/finance.js?v=20261230190627") },
  reports: { perm: "reports", load: () => import("./views/reports.js?v=20261230190627") },
  rentals: { permAny: ["roomBookings", "workspaceVisits"], load: () => import("./views/rentals.js?v=20261230190627") },
  booking: { perm: "roomBookings", load: () => import("./views/rentals.js?v=20261230190627"), detail: true },
  clients: { perm: "clients", load: () => import("./views/clients.js?v=20261230190627") },
  branches: { load: () => import("./views/branches.js?v=20261230190627") },
  settings: { admin: true, load: () => import("./views/settings.js?v=20261230190627") },
  trash: { admin: true, load: () => import("./views/trash.js?v=20261230190627") }
};

// إخفاء الأجزاء اللي المستخدم مالوش صلاحية عليها
document.querySelectorAll("#sideNav [data-admin]").forEach((a) => a.classList.toggle("d-none", !isAdmin));
document.querySelectorAll("#sideNav [data-perm], #bottomNav [data-perm]").forEach((a) => a.classList.toggle("d-none", !can(session, a.dataset.perm)));
document.querySelectorAll("#sideNav [data-perm-any], #bottomNav [data-perm-any]").forEach((a) => a.classList.toggle("d-none", !a.dataset.permAny.split(",").some((m) => can(session, m))));
document.querySelectorAll("#sideNav .nav-section").forEach((s) => {
  const any = [...document.querySelectorAll("#sideNav [data-admin], #sideNav [data-perm='auditLog']")].some((a) => !a.classList.contains("d-none"));
  s.classList.toggle("d-none", !any);
});

// الفروع: لينك الفروع للمدير (أو اللي بيشوف المحاضرات لو فيه فروع)، واختيار الفرع فوق
const { loadBranches, branchesOn, mountBranchSwitcher } = await import("./branches.js?v=20261230190627");
await loadBranches().catch(() => null);
document.getElementById("navBranches").classList.toggle("d-none", !(isAdmin || (branchesOn() && can(session, "sessions"))));
mountBranchSwitcher(document.getElementById("branchSlot"), () => show());
// تأجير القاعات والـ Workspace (لو الأكاديمية مفعّلاها)
{
  const { loadRental } = await import("./rental.js?v=20261230190627");
  const rc = await loadRental().catch(() => null);
  const on = rc && (rc.roomsOn || rc.workspaceOn);
  document.getElementById("navRentals").classList.toggle("d-none", !(on && ((rc.roomsOn && can(session, "roomBookings")) || (rc.workspaceOn && can(session, "workspaceVisits")))));
  document.getElementById("navClients").classList.toggle("d-none", !(on && can(session, "clients")));
}
// اشتراك الأكاديمية قرّب يخلص: تنبيه للمدير قبلها بـ 7 أيام
{
  const end = session.tenant.endDate;
  const days = end && end.toMillis ? Math.ceil((end.toMillis() - Date.now()) / 86400000) : null;
  if (realAdmin && days !== null && days <= 7) {
    const msg = t("sub_ends_in").replace("{n}", days).replace("{d}", end.toDate().toLocaleDateString("en-GB"));
    document.getElementById("viewRoot").insertAdjacentHTML("beforebegin", `<div class="alert alert-warning sub-warn d-flex flex-wrap align-items-center gap-2 mb-0" role="status">
      <i class="bi bi-hourglass-split"></i><span>${esc(msg)}</span>
      <a class="btn btn-sm btn-wa btn-wide ms-auto" href="https://wa.me/201147420383" target="_blank" rel="noopener"><i class="bi bi-whatsapp"></i> ${t("sub_renew")}</a></div>`);
  }
}
// عدّ الطلاب النشطين (أساس فاتورة المنصة): مرة في كل جلسة للمدير، والقمة بتزيد بس
if (realAdmin && !preview) session.usagePromise = import("./billing.js?v=20261230190627").then((m) => m.recordUsage(session.tenant.id, { by: "app" })).catch((e) => { console.error("usage", e); return null; });
// نسخة احتياطية تلقائية مرة في اليوم (المدير بس، في الخلفية)
if (realAdmin && !preview && !DEMO) {
  let go = true;
  try { go = !sessionStorage.getItem("akd_backup"); sessionStorage.setItem("akd_backup", "1"); } catch (e) { /* ignore */ }
  if (go) import("./backup.js?v=20261230190627").then(async (m) => {
    if (await m.autoBackupIfNeeded(session.tenant.id, session.tenant.lastBackupAt, session.profile.name || "")) await m.pruneBackups(session.tenant.id);
  }).catch((e) => console.error("backup", e));
}
// المدير: نكمّل بيانات الفروع الناقصة على الطلاب والمجموعات (مرة كل جلسة)
if (realAdmin && !preview && branchesOn()) {
  let doSync = true;
  try { doSync = !sessionStorage.getItem("akd_bsync"); sessionStorage.setItem("akd_bsync", "1"); } catch (e) { /* ignore */ }
  if (doSync) import("./branches.js?v=20261230190627").then((m) => m.syncBranchFields()).catch((e) => console.error("branch sync", e));
}

const root = document.getElementById("viewRoot");

function placeholder() {
  root.innerHTML = `<div class="card card-soft p-5 text-center text-muted"><i class="bi bi-cone-striped fs-1 mb-2"></i><p class="mb-0">${t("coming_soon")}</p></div>`;
}

// صفوف جدول المجموعات (بتتعرض في أكتر من صفحة) بتفتح المجموعة
document.addEventListener("click", (e) => { const r = e.target.closest("[data-ggo]"); if (r && !e.target.closest("a, button")) location.hash = r.dataset.ggo; });

async function show() {
  const [name, param] = (location.hash.slice(1) || "dashboard").split("/");
  const navKey = { course: "courses", group: "groups", student: "students", instructor: "instructors", booking: "rentals" }[name] || name;
  document.querySelectorAll("#sideNav .nav-link, #bottomNav a").forEach((a) => a.classList.toggle("active", a.dataset.view === navKey));
  toggleSidebar(false);
  window.scrollTo(0, 0);
  const v = views[name];
  if (!v) return placeholder();
  if ((v.admin && !isAdmin) || (v.perm && !can(session, v.perm)) || (v.permAny && !v.permAny.some((m) => can(session, m)))) { location.hash = "#dashboard"; return; }
  root.innerHTML = `<div class="text-center text-muted py-5"><div class="spinner-border"></div></div>`;
  try {
    const mod = await v.load();
    if (v.detail) await mod.renderDetail(root, param);
    else await mod.render(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`;
  }
}

document.getElementById("langBtn").addEventListener("click", () => {
  toggleLang();
  document.getElementById("roleBadge").textContent = preview ? t("previewing") : t(isAdmin ? "role_admin" : "role_employee");
  show();
});
window.addEventListener("hashchange", show);
show();
if (realAdmin && !preview) import("./migrate.js?v=20261230190627").then((m) => m.runMigrations()).catch((e) => console.error(e));
import("./search.js?v=20261230190627").then((m) => m.initSearch(session));
