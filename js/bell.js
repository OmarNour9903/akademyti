// جرس الإشعارات في بوابة الطالب والمحاضر
import { fs } from "./firebase.js?v=20261230190627";
import { session, col, ref } from "./data.js?v=20261230190627";
import { t, currentLang } from "./i18n.js?v=20261230190627";
import { esc, fill, openModal, safeHash } from "./util.js?v=20261230190627";

const ICON = {
  pay_approved: "bi-check-circle", pay_rejected: "bi-x-circle", enrolled: "bi-journal-plus", transferred: "bi-arrow-left-right",
  enroll_cancelled: "bi-journal-x", eval_added: "bi-star", disc_added: "bi-exclamation-octagon", disc_lifted: "bi-shield-check",
  content_added: "bi-collection-play", sessions_planned: "bi-calendar-week", session_added: "bi-calendar-plus", session_changed: "bi-calendar-event",
  link_changed: "bi-camera-video", inst_group: "bi-people", inst_student: "bi-person-plus"
};

const me = () => `${session().role}:${session().profile.refId}`;
const ago = (ts) => {
  if (!ts || !ts.seconds) return "";
  const m = Math.round((Date.now() / 1000 - ts.seconds) / 60);
  if (m < 1) return t("just_now");
  if (m < 60) return fill(t("ago_min"), { n: m });
  if (m < 1440) return fill(t("ago_hour"), { n: Math.round(m / 60) });
  return new Date(ts.seconds * 1000).toLocaleDateString(currentLang() === "en" ? "en-GB" : "ar-EG-u-nu-latn", { day: "numeric", month: "short" });
};
// القيم اللي اسمها بينتهي بـ Key بتتترجم وقت العرض (عشان تظهر بلغة اللي بيقرا)
export const noteText = (n) => {
  const p = {};
  Object.entries(n.p || {}).forEach(([k, v]) => { if (k.endsWith("Key")) p[k.slice(0, -3)] = `<b>${esc(t(v))}</b>`; else p[k] = `<b><bdi class="text-nowrap">${esc(v)}</bdi></b>`; });
  return fill(t("n_" + n.kind), p);
};

export function startBell(btn) {
  const badge = btn.querySelector(".bell-count");
  // العداد بيتحدث لوحده أول ما يوصل إشعار جديد
  fs.onSnapshot(fs.query(col("notifications"), fs.where("to", "==", me()), fs.where("read", "==", false), fs.limit(99)), (snap) => {
    const n = snap.size;
    badge.textContent = n > 9 ? "9+" : String(n);
    badge.classList.toggle("d-none", !n);
    btn.setAttribute("aria-label", `${t("notifications")}${n ? ` (${n})` : ""}`);
  }, (e) => console.warn("bell", e.code || e));

  btn.addEventListener("click", async () => {
    const body = openModal(t("notifications"), `<div class="text-center py-4"><div class="spinner-border"></div></div>`, () => {}, { size: "md", submitLabel: t("close"), noCancel: true });
    try {
      const snap = await fs.getDocs(fs.query(col("notifications"), fs.where("to", "==", me()), fs.limit(40)));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      body.innerHTML = list.length ? `<ul class="note-list">${list.map((n) => `<li><a href="${esc(safeHash(n.link || "#home"))}" class="note-item ${n.read ? "" : "unread"}">
          <i class="bi ${ICON[n.kind] || "bi-bell"} note-icon" aria-hidden="true"></i>
          <span class="flex-grow-1 min-w-0"><span class="d-block">${noteText(n)}</span><small class="text-muted">${ago(n.createdAt)}</small></span>
          ${n.read ? "" : `<span class="note-dot" title="${t("new")}"></span>`}</a></li>`).join("")}</ul>`
        : `<div class="text-center text-muted py-4"><i class="bi bi-bell-slash fs-2 d-block mb-2"></i>${t("no_notifications")}</div>`;
      body.querySelectorAll(".note-item").forEach((a) => a.addEventListener("click", () => bootstrap.Modal.getInstance(document.getElementById("appModal"))?.hide()));
      // فتح القايمة = اتقرت
      const ids = list.filter((n) => !n.read).map((n) => n.id);
      await Promise.all(ids.map((id) => fs.updateDoc(ref("notifications", id), { read: true, readAt: fs.serverTimestamp() }).catch(() => {})));
    } catch (e) {
      console.warn(e);
      body.innerHTML = `<div class="alert alert-danger">${t("err_generic")}</div>`;
    }
  });
}
