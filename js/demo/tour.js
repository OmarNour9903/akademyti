// جولة وضع التجربة: كل دور ليه خطوات. الخطوة اللي عنصرها مش موجود (مفيش صلاحية مثلًا) بتتخطى
import { t, currentLang } from "../i18n.js?v=20261226170926";
import { esc } from "../util.js?v=20261226170926";

const S = (sel, ar, en, hash) => ({ sel, ar, en, hash });
const DEMO_BAR = S("#demoRole", "من هنا تدخل بعين أي حد: المدير، أو موظف من الموظفين، أو محاضر، أو طالب. ولو ضفت شخص جديد هيظهر هنا.", "Switch to anyone from here: the admin, an employee, an instructor or a student. People you add show up here too.");
const STEPS = {
  admin: [
    S(".stat-card, #startBox", "لوحة التحكم: أرقام الأكاديمية، ومحاضرات النهارده، وإيرادات الشهر، وآخر نشاط.", "The dashboard: academy numbers, today's sessions, this month's income and the latest activity.", "#dashboard"),
    S("#rows tr", "قايمة الطلاب: ابحث بالاسم أو الكود أو الموبايل، ودوس على أي طالب تفتح ملفه.", "The student list: search by name, code or phone, and open any student's file.", "#students"),
    S(".stu-tabs", "ملف الطالب: كورساته وأقساطه وحضوره ودفعاته وانضباطه، ومنه تسجّل دفعة أو اشتراك جديد.", "The student's file: courses, installments, attendance, payments and discipline. Record a payment or a new enrollment from here.", "#student/s01"),
    S("[data-gtab='sessions']", "صفحة المجموعة: المحاضرات والحضور. فيه محاضرة النهارده، جرّب تسجّل حضورها أو تمسح كود QR.", "The group page: sessions and attendance. There's a session today — try taking attendance or scanning a QR code.", "#group/g1"),
    S("#tabBody", "الأقساط المتأخرة: كل قسط عدّى ميعاده، وقصاده رسالة تذكير جاهزة على الواتساب.", "Overdue installments, each with a ready WhatsApp reminder.", "#finance/overdue"),
    S("#tabBody", "طلبات الدفع الأونلاين: الطالب بيحوّل ويرفع صورة التحويل، وإنت توافق أو ترفض.", "Online payment requests: students transfer and upload a screenshot; you approve or reject.", "#finance/requests"),
    S("#repBody", "التقارير المالية شهر بشهر، وتقدر تطبعها أو تصدّرها Excel.", "Monthly financial reports you can print or export to Excel.", "#reports"),
    S("#deptRows", "الأقسام والصلاحيات: كل قسم بيشوف ويعدّل اللي إنت تسمحله بيه بس.", "Departments and permissions: each department sees and edits only what you allow.", "#departments"),
    DEMO_BAR
  ],
  employee: [
    S(".stat-card, .card", "لوحة التحكم بتعرض بس الحاجات المسموح لك بيها.", "Your dashboard only shows what you're allowed to see.", "#dashboard"),
    S("#sideNav", "القايمة فيها الأجزاء اللي صلاحياتك بتسمح بيها بس. قارن بين موظف الاستقبال والحسابات والشؤون الأكاديمية.", "The menu only has the sections your permissions allow. Compare reception, accounts and academic affairs.", ""),
    S("#rows tr", "الطلاب: تضيف طالب وتسجله في مجموعة وتسجل دفعاته.", "Students: add a student, enroll them and record their payments.", "#students"),
    S("[data-gtab='sessions']", "المحاضرات والحضور: تسجيل الحضور يدوي أو بمسح كود QR الطالب.", "Sessions and attendance: mark attendance by hand or by scanning the student's QR code.", "#group/g1"),
    S("#tabBody", "الحسابات: الدفعات والمصروفات والخزن حسب صلاحياتك.", "Finance: payments, expenses and treasuries, depending on your permissions.", "#finance"),
    S("#repBody", "التقارير المالية.", "Financial reports.", "#reports"),
    DEMO_BAR
  ],
  instructor: [
    S(".today-card, .portal-head", "بوابة المحاضر: محاضرات النهارده ومجموعاته في مكان واحد.", "The instructor portal: today's sessions and groups in one place.", "#home"),
    S("#bellBtn", "الإشعارات: أي تغيير في مواعيده أو طالب جديد في مجموعته بيوصله هنا.", "Notifications: schedule changes or new students in their groups show up here.", "#home"),
    S(".course-tile", "دوس على أي مجموعة تشوف طلابها ومحاضراتها.", "Open any group to see its students and sessions.", "#home"),
    S("[data-tab]", "صفحة المجموعة: المحاضرات والحضور والطلاب. المحاضر يقدر يسجل الحضور من موبايله لو المدير سمحله.", "The group page: sessions, attendance and students. Instructors can take attendance from their phone if allowed.", "#group/g1"),
    DEMO_BAR
  ],
  student: [
    S("#myQr", "كود الحضور: الطالب يفتحه والمحاضر أو الموظف يصوّره، والحضور بيتسجل لوحده.", "The attendance code: staff scan it and attendance is marked automatically.", "#home"),
    S(".alert-danger, .course-tile", "تنبيه الأقساط المتأخرة، ومنه على طول للتفاصيل والدفع.", "Overdue installment alert, with a direct link to details and payment.", "#home"),
    S(".course-tile", "كورساتي: نسبة الحضور والمتبقي والقسط الجاي لكل كورس.", "My courses: attendance rate, balance and next installment for each course.", "#home"),
    S("#bellBtn", "الإشعارات: الدفعات والمواعيد والمحتوى الجديد.", "Notifications: payments, schedule changes and new content.", "#home"),
    S(".course-filter", "صفحة الكورس: الحضور والتقييمات والأقساط والمحتوى. ومنها يدفع أونلاين ويرفع صورة التحويل.", "The course page: attendance, evaluations, installments and content. Students pay online from here.", "#course/e01"),
    DEMO_BAR
  ]
};

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
async function waitFor(sel, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (el) return el;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

let active = null;
export async function startTour(session) {
  if (active) active.close();
  const steps = STEPS[session.role] || STEPS.employee;
  const ar = currentLang() !== "en";
  const spot = document.createElement("div"); spot.className = "tour-spot";
  const pop = document.createElement("div"); pop.className = "tour-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-modal", "false");
  document.body.append(spot, pop);
  let i = 0, el = null, dir = 1;
  const place = () => {
    if (!el) return;
    const r = el.getBoundingClientRect(), m = 6;
    Object.assign(spot.style, { top: `${r.top - m}px`, left: `${r.left - m}px`, width: `${r.width + m * 2}px`, height: `${Math.min(r.height + m * 2, innerHeight - 20)}px` });
    const pw = Math.min(340, innerWidth - 24), ph = pop.offsetHeight || 160;
    let top = r.bottom + 14;
    if (top + ph > innerHeight - 10) top = Math.max(10, r.top - ph - 14);
    let left = r.left + r.width / 2 - pw / 2;
    left = Math.max(12, Math.min(left, innerWidth - pw - 12));
    Object.assign(pop.style, { top: `${top}px`, left: `${left}px`, width: `${pw}px` });
  };
  const close = () => { spot.remove(); pop.remove(); removeEventListener("resize", place); removeEventListener("scroll", place, true); document.removeEventListener("keydown", onKey); active = null; };
  const onKey = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowLeft") go(ar ? 1 : -1); if (e.key === "ArrowRight") go(ar ? -1 : 1); };
  const show = async () => {
    if (i < 0) i = 0;
    if (i >= steps.length) { close(); return; }
    const st = steps[i];
    if (st.hash && location.hash !== st.hash) location.hash = st.hash;
    pop.innerHTML = `<div class="text-center py-2"><div class="spinner-border spinner-border-sm"></div></div>`;
    el = await waitFor(st.sel);
    if (!active) return;
    if (!el) { i += dir; show(); return; }
    el.scrollIntoView({ block: "center", behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
    pop.innerHTML = `<p class="mb-3">${esc(ar ? st.ar : st.en)}</p>
      <div class="d-flex align-items-center gap-2">
        <span class="small text-muted">${i + 1} / ${steps.length}</span>
        <button type="button" class="btn btn-sm btn-link text-muted ms-auto" data-t="end">${t("demo_tour_end")}</button>
        ${i > 0 ? `<button type="button" class="btn btn-sm btn-light" data-t="prev">${t("demo_tour_prev")}</button>` : ""}
        <button type="button" class="btn btn-sm btn-brand" data-t="next">${t(i === steps.length - 1 ? "demo_tour_done" : "demo_tour_next")}</button>
      </div>`;
    pop.setAttribute("aria-label", `${t("demo_tour")} ${i + 1}/${steps.length}`);
    pop.querySelector('[data-t="end"]').addEventListener("click", close);
    pop.querySelector('[data-t="prev"]')?.addEventListener("click", () => go(-1));
    pop.querySelector('[data-t="next"]').addEventListener("click", () => go(1));
    requestAnimationFrame(place);
    pop.querySelector('[data-t="next"]').focus({ preventScroll: true });
  };
  const go = (d) => { dir = d; i += d; show(); };
  active = { close };
  addEventListener("resize", place); addEventListener("scroll", place, true); document.addEventListener("keydown", onKey);
  show();
}
