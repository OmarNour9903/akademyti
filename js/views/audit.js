import { fs } from "../firebase.js?v=20261129160052";
import { t } from "../i18n.js?v=20261129160052";
import { esc } from "../util.js?v=20261129160052";
import { col } from "../data.js?v=20261129160052";
import { MODULES, label } from "../perms.js?v=20261129160052";

const entityLabel = (e) => {
  const m = MODULES.find((x) => x.key === e);
  if (e === "treasuries") return t("treasuries_entity");
  return m ? label(m) : t(e) || e;
};

function fmt(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
}

export async function render(root) {
  root.innerHTML = `<h1 class="h4 fw-bold mb-4">${t("audit_log")}</h1>
    <div class="card card-soft"><div class="table-responsive"><table class="table table-sm align-middle mb-0">
      <thead><tr><th>${t("when")}</th><th>${t("actor")}</th><th>${t("action")}</th><th>${t("section")}</th><th>${t("item")}</th></tr></thead>
      <tbody id="auditRows"><tr><td colspan="5" class="text-center text-muted py-4">...</td></tr></tbody></table></div></div>
    <p class="text-muted small mt-2">${t("audit_note")}</p>`;
  const snap = await fs.getDocs(fs.query(col("auditLog"), fs.orderBy("at", "desc"), fs.limit(200)));
  const body = root.querySelector("#auditRows");
  if (snap.empty) { body.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">${t("no_data")}</td></tr>`; return; }
  const rows = snap.docs.map((d) => d.data());
  body.innerHTML = rows.map((x, i) => {
    const diff = changes(x);
    return `<tr><td class="small text-nowrap" dir="ltr">${fmt(x.at)}</td>
      <td>${esc(x.actorName)}${["student", "instructor"].includes(x.actorType) ? ` <span class="badge text-bg-light">${t("actor_" + x.actorType)}</span>` : ""}</td>
      <td><span class="badge audit-${esc(x.action)}">${esc(t("a_" + x.action))}</span></td>
      <td>${esc(entityLabel(x.entity))}</td>
      <td>${esc(x.label)}${diff.length ? ` <button type="button" class="btn btn-link btn-sm p-0 ms-1 align-baseline" data-diff="${i}" aria-expanded="false">${t("show_changes")}</button>
        <div class="audit-diff d-none" id="diff${i}">${diff.map(([k, b, a]) => `<div><span class="text-muted">${esc(fieldName(k))}:</span> ${b !== undefined ? `<del>${esc(val(b))}</del> ← ` : ""}<b>${esc(val(a))}</b></div>`).join("")}</div>` : ""}</td></tr>`;
  }).join("");
  body.querySelectorAll("[data-diff]").forEach((b) => b.addEventListener("click", () => {
    const box = body.querySelector("#diff" + b.dataset.diff);
    const open = box.classList.toggle("d-none") === false;
    b.setAttribute("aria-expanded", open);
    b.textContent = t(open ? "hide_changes" : "show_changes");
  }));
}

// التغييرات: [الحقل، القيمة قبل، القيمة بعد]
const SKIP = ["updatedAt", "createdAt", "selfUpdatedAt", "deleted", "code"];
function changes(x) {
  const b = x.before || {}, a = x.after || {};
  if (typeof a !== "object" || typeof b !== "object") return [];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !SKIP.includes(k));
  return keys.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .map((k) => [k, x.before ? (b[k] ?? "") : undefined, a[k] ?? ""]).slice(0, 15);
}
const fieldName = (k) => { const v = t(k); return v === k ? (t("f_" + k) !== "f_" + k ? t("f_" + k) : k) : v; };
const val = (v) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v).slice(0, 120) : String(v));
