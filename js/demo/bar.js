// شريط وضع التجربة: الدخول بعين أي دور، والجولة، والخروج (البيانات بترجع لأصلها)
import { t, currentLang } from "../i18n.js?v=20261224130702";
import { esc } from "../util.js?v=20261224130702";
import { listDemoUsers, rawCollection, ensurePortalUser, switchTo, exitDemo } from "./mock.js?v=20261224130702";

const homeOf = (type) => (type === "student" || type === "instructor" ? "portal.html#home" : "app.html#dashboard");

export function mountDemoBar(session) {
  const users = listDemoUsers();
  const depts = Object.fromEntries(rawCollection("departments").map((d) => [d.id, d.name]));
  const emps = rawCollection("employees").filter((e) => !e.deleted);
  // الطلاب والمحاضرين كلهم (حتى اللي الزائر ضافهم من غير حساب بوابة)
  const studs = rawCollection("students").filter((s) => !s.deleted && s.status !== "archived");
  const insts = rawCollection("instructors").filter((s) => !s.deleted && s.status !== "archived");
  const cur = session.user.uid;
  const opt = (value, label) => `<option value="${esc(value)}" ${value === cur || value === `${session.role}:${session.profile.refId}` ? "selected" : ""}>${esc(label)}</option>`;
  const admins = users.filter((u) => u.type === "admin");
  const empUsers = users.filter((u) => u.type === "employee");
  const html = `
    <optgroup label="${t("role_admin")}">${admins.map((u) => opt(u.uid, u.name)).join("")}</optgroup>
    <optgroup label="${t("employees")}">${empUsers.map((u) => { const e = emps.find((x) => x.id === u.refId); return opt(u.uid, `${u.name}${e && depts[e.departmentId] ? ` — ${depts[e.departmentId]}` : ""}`); }).join("")}</optgroup>
    <optgroup label="${t("instructors")}">${insts.map((s) => opt(`instructor:${s.id}`, s.name)).join("")}</optgroup>
    <optgroup label="${t("students")}">${studs.map((s) => opt(`student:${s.id}`, `${s.name} (${s.code})`)).join("")}</optgroup>`;
  const bar = document.createElement("div");
  bar.className = "demo-dock";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", t("demo_mode"));
  bar.innerHTML = `
    <span class="demo-tag" title="${t("demo_note")}"><i class="bi bi-stars"></i> <span class="d-none d-md-inline">${t("demo_mode")}</span></span>
    <label class="visually-hidden" for="demoRole">${t("demo_view_as")}</label>
    <span class="demo-eye d-none d-md-inline">${t("demo_view_as")}</span>
    <select id="demoRole" class="form-select form-select-sm">${html}</select>
    <button type="button" class="btn btn-sm btn-light" id="demoTour" title="${t("demo_tour")}" aria-label="${t("demo_tour")}"><i class="bi bi-signpost-split"></i> <span class="d-none d-md-inline">${t("demo_tour")}</span></button>
    <button type="button" class="btn btn-sm btn-outline-light" id="demoExit" title="${t("demo_exit")}" aria-label="${t("demo_exit")}"><i class="bi bi-box-arrow-left"></i> <span class="d-none d-lg-inline">${t("demo_exit")}</span></button>`;
  document.body.appendChild(bar);
  document.body.classList.add("demo-on");

  bar.querySelector("#demoRole").addEventListener("change", (ev) => {
    const v = ev.target.value;
    let uid = v, type;
    if (v.startsWith("student:") || v.startsWith("instructor:")) {
      const [kind, id] = v.split(":");
      const person = (kind === "student" ? studs : insts).find((x) => x.id === id);
      uid = ensurePortalUser(kind, person);
      type = kind;
    } else type = (users.find((u) => u.uid === v) || {}).type;
    switchTo(uid);
    const target = homeOf(type);
    if (location.pathname.endsWith(target.split("#")[0])) { location.hash = target.split("#")[1]; location.reload(); }
    else location.href = target;
  });
  bar.querySelector("#demoTour").addEventListener("click", () => import("./tour.js?v=20261224130702").then((m) => m.startTour(session)));
  bar.querySelector("#demoExit").addEventListener("click", () => exitDemo());

  // أول دخول: رسالة ترحيب صغيرة بتعرض الجولة
  try {
    if (!sessionStorage.getItem("akd_demo_hello")) {
      sessionStorage.setItem("akd_demo_hello", "1");
      const tip = document.createElement("div");
      tip.className = "demo-hello";
      tip.innerHTML = `<b>${t("demo_hello_title")}</b><p class="mb-2 small">${t("demo_hello_text")}</p>
        <div class="d-flex gap-2"><button type="button" class="btn btn-sm btn-brand" id="helloTour">${t("demo_tour")}</button><button type="button" class="btn btn-sm btn-light" id="helloClose">${t("close")}</button></div>`;
      document.body.appendChild(tip);
      tip.querySelector("#helloClose").addEventListener("click", () => tip.remove());
      tip.querySelector("#helloTour").addEventListener("click", () => { tip.remove(); import("./tour.js?v=20261224130702").then((m) => m.startTour(session)); });
    }
  } catch (e) { /* ignore */ }
  document.documentElement.lang = currentLang();
}
