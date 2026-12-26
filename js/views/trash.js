import { db, fs } from "../firebase.js?v=20261226153854";
import { t } from "../i18n.js?v=20261226153854";
import { esc, toast, confirmBox } from "../util.js?v=20261226153854";
import { col, ref, userRef, restore, purge, audit, session } from "../data.js?v=20261226153854";

// الأجزاء اللي بتدخل السلة (هتزيد مع كل مرحلة)
const SOURCES = [
  { key: "departments", title: () => (x) => x.name },
  { key: "employees", title: () => (x) => `${x.code} ${x.name}` },
  { key: "courses", title: () => (x) => `${x.code} ${x.name}` },
  { key: "groups", title: () => (x) => `${x.code} ${x.courseName || ""}` },
  { key: "students", title: () => (x) => `${x.code} ${x.name}` },
  { key: "instructors", title: () => (x) => `${x.code} ${x.name}` },
  { key: "sessions", title: () => (x) => `${x.groupCode} — #${x.no || ""} (${x.date})` },
  { key: "content", title: () => (x) => x.title },
  { key: "discipline", title: () => (x) => `${x.studentCode} ${x.studentName} — ${x.date}` }
];

export async function render(root) {
  root.innerHTML = `<h1 class="h4 fw-bold mb-1">${t("trash")}</h1>
    <p class="text-muted small mb-4">${t("trash_note")}</p>
    <div class="card card-soft"><div class="table-responsive"><table class="table align-middle mb-0">
      <thead><tr><th>${t("section")}</th><th>${t("item")}</th><th>${t("deleted_by")}</th><th></th></tr></thead>
      <tbody id="trashRows"><tr><td colspan="4" class="text-center text-muted py-4">...</td></tr></tbody></table></div></div>`;
  const items = [];
  for (const s of SOURCES) {
    const snap = await fs.getDocs(fs.query(col(s.key), fs.where("deleted", "==", true)));
    snap.forEach((d) => items.push({ src: s.key, id: d.id, data: d.data(), title: s.title()(d.data()) }));
  }
  const body = root.querySelector("#trashRows");
  archive(root);
  if (!items.length) { body.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">${t("trash_empty")}</td></tr>`; return; }
  body.innerHTML = items.map((it, i) => `<tr>
    <td>${t(it.src)}</td><td class="fw-semibold">${esc(it.title)}</td><td class="small">${esc(it.data.deletedBy || "-")}</td>
    <td class="text-end text-nowrap">
      <button class="btn btn-sm btn-outline-success btn-wide" data-restore="${i}"><i class="bi bi-arrow-counterclockwise"></i> ${t("restore")}</button>
      <button class="btn btn-sm btn-outline-danger btn-wide" data-purge="${i}"><i class="bi bi-x-octagon"></i> ${t("purge")}</button>
    </td></tr>`).join("");
  body.querySelectorAll("[data-restore]").forEach((b) => b.addEventListener("click", async () => {
    const it = items[b.dataset.restore];
    await restore(it.src, it.id, it.title);
    if (it.src === "employees") await fs.updateDoc(userRef(it.data.uid), { status: it.data.status || "active" });
    toast(t("restored"));
    render(root);
  }));
  body.querySelectorAll("[data-purge]").forEach((b) => b.addEventListener("click", async () => {
    const it = items[b.dataset.purge];
    if (!(await confirmBox(`${t("purge_confirm")} "${it.title}"`, { label: t("purge") }))) return;
    await purge(it.src, it.id, it.title);
    toast(t("purged"));
    render(root);
  }));
}

// اللي اتمسح نهائي من السلة في آخر 180 يوم: يرجع للسلة تاني، ومنها يترجّع عادي
async function archive(root) {
  const since = fs.Timestamp.fromDate(new Date(Date.now() - 180 * 86400000));
  const snap = await fs.getDocs(fs.query(col("deletedArchive"), fs.where("deletedAt", ">=", since), fs.orderBy("deletedAt", "desc"))).catch(() => null);
  const list = snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.restoredAt) : [];
  if (!list.length) return;
  const fmt = (ts) => (ts && ts.toDate ? ts.toDate().toLocaleDateString("en-GB") : "-");
  root.insertAdjacentHTML("beforeend", `<h2 class="h6 fw-bold mt-4 mb-1"><i class="bi bi-shield-check text-brand"></i> ${t("purged_archive")}</h2>
    <p class="text-muted small mb-2">${t("purged_archive_hint")}</p>
    <div class="card card-soft"><div class="table-responsive"><table class="table align-middle mb-0">
      <thead><tr><th>${t("section")}</th><th>${t("item")}</th><th>${t("deleted_by")}</th><th>${t("date")}</th><th></th></tr></thead>
      <tbody>${list.map((x, i) => `<tr><td>${t(x.coll)}</td><td class="fw-semibold">${esc(x.label)}</td><td class="small">${esc(x.deletedBy || "-")}</td><td class="small" dir="ltr">${fmt(x.deletedAt)}</td>
        <td class="text-end"><button class="btn btn-sm btn-outline-success btn-wide" data-unpurge="${i}"><i class="bi bi-arrow-counterclockwise"></i> ${t("back_to_trash")}</button></td></tr>`).join("")}</tbody></table></div></div>`);
  root.querySelectorAll("[data-unpurge]").forEach((b) => b.addEventListener("click", async () => {
    const x = list[b.dataset.unpurge];
    b.disabled = true;
    try {
      const { unpack } = await import("../backup.js?v=20261226153854");
      const data = unpack(x.data);
      await fs.setDoc(ref(x.coll, x.docId), { ...data, deleted: true });
      await fs.updateDoc(ref("deletedArchive", x.id), { restoredAt: fs.serverTimestamp(), restoredBy: session().profile.name || "" });
      await audit("restore", x.coll, x.docId, x.label);
      toast(t("back_in_trash"));
      render(root);
    } catch (e) { console.error(e); toast(t("err_generic"), "danger"); b.disabled = false; }
  }));
}
