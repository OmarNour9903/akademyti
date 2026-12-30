import { t } from "./i18n.js?v=20261230190627";

// "اهلاً {name}" + {name:"عمر"}
export const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));
// رقم مصري للواتساب: 01xxxxxxxxx → 201xxxxxxxxx
export function waNumber(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = "2" + d;
  else if (d.length === 10 && d.startsWith("1")) d = "20" + d;
  return d.length >= 10 ? d : "";
}
export const waLink = (phone, text = "") => { const n = waNumber(phone); return n ? `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}` : ""; };
export function phoneLinks(phone) {
  if (!phone) return "-";
  const n = waNumber(phone);
  return `<span class="phone-links"><span dir="ltr">${esc(phone)}</span>${n ? `
    <a class="btn btn-sm btn-wa" href="${waLink(phone)}" target="_blank" rel="noopener" title="${t("whatsapp")}" aria-label="${t("whatsapp")}"><i class="bi bi-whatsapp"></i></a>
    <a class="btn btn-sm btn-outline-secondary" href="tel:${esc(String(phone).replace(/[^\d+]/g, ""))}" title="${t("call")}" aria-label="${t("call")}"><i class="bi bi-telephone"></i></a>` : ""}</span>`;
}

// أزرار الصفحات تحت الجداول. الـ size الافتراضي 25 صف
export const PAGE_SIZE = 25;
export function pagerHtml(total, page, size = PAGE_SIZE) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return "";
  const from = page * size + 1, to = Math.min(total, (page + 1) * size);
  return `<nav class="pager" aria-label="${t("pages")}">
    <button type="button" class="btn btn-sm btn-light" data-page="${page - 1}" ${page <= 0 ? "disabled" : ""} aria-label="${t("prev_page")}"><i class="bi bi-chevron-right"></i></button>
    <span class="small">${fill(t("page_x_of_y"), { from, to, total })}</span>
    <button type="button" class="btn btn-sm btn-light" data-page="${page + 1}" ${page >= pages - 1 ? "disabled" : ""} aria-label="${t("next_page")}"><i class="bi bi-chevron-left"></i></button>
  </nav>`;
}
export function bindPager(box, go) { box.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.page)))); }

// الأزرار اللي عليها أيقونة بس: لما الماوس يقف عليها يظهر اسمها (من aria-label)
export function autoTitles(root = document.body) {
  const fix = (scope) => scope.querySelectorAll("button[aria-label]:not([title]), a[aria-label]:not([title])").forEach((el) => { el.title = el.getAttribute("aria-label"); });
  fix(root);
  new MutationObserver(() => fix(root)).observe(root, { childList: true, subtree: true });
}

// رابط خارجي آمن: http/https بس (يمنع javascript: و data: وغيرهم)، وإلا بيرجع "#"
export const safeUrl = (u) => { const s = String(u ?? "").trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : "#"; };
// رابط داخلي جوه السيستم (#...) بس
export const safeHash = (u) => { const s = String(u ?? "").trim(); return /^#[\w\/-]*$/.test(s) ? s : "#home"; };
// صورة مرفوعة (إيصال الدفع): data:image بصيغة base64 بس
export const safeImg = (u) => { const s = String(u ?? ""); return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : ""; };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function toast(msg, type = "success") {
  const box = document.getElementById("toastBox");
  const div = document.createElement("div");
  div.className = `alert alert-${type} shadow-sm mb-2`;
  div.textContent = msg;
  box.appendChild(div);
  setTimeout(() => div.remove(), 3500);
}

let modal, submitHandler, allowSubmit = true;
let previewMode = false;
export const setPreviewMode = (v) => { previewMode = v; };
export const isPreview = () => previewMode;
function modalEls() {
  const el = document.getElementById("appModal");
  if (!modal) {
    modal = new window.bootstrap.Modal(el);
    document.getElementById("appModalForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!submitHandler) return;
      if (!allowSubmit) {
        const e = document.getElementById("appModalError");
        e.textContent = t("preview_readonly");
        e.classList.remove("d-none");
        return;
      }
      const btn = document.getElementById("appModalSubmit");
      const err = document.getElementById("appModalError");
      btn.disabled = true;
      err.classList.add("d-none");
      try {
        const keepOpen = (await submitHandler(ev.target)) === false;
        if (!keepOpen) modal.hide();
      } catch (e) {
        console.error(e);
        err.textContent = e.userMessage || t("err_generic");
        err.classList.remove("d-none");
      } finally {
        btn.disabled = false;
      }
    });
  }
  return el;
}

// يفتح نافذة فيها فورم. onSubmit(form) لو رجّعت false النافذة تفضل مفتوحة
export function openModal(title, bodyHtml, onSubmit, { submitLabel, danger = false, size = "lg", allowInPreview = false, noCancel = false } = {}) {
  modalEls();
  // نوافذ العرض بس (زي الإشعارات) فيها زرار واحد "إغلاق"
  document.querySelector("#appModalForm .modal-footer [data-bs-dismiss]")?.classList.toggle("d-none", noCancel);
  allowSubmit = !previewMode || allowInPreview;
  document.getElementById("appModalDialog").className = `modal-dialog modal-dialog-scrollable modal-fullscreen-sm-down modal-${size}`;
  document.getElementById("appModalTitle").textContent = title;
  document.getElementById("appModalBody").innerHTML = `<div id="appModalError" class="alert alert-danger d-none"></div>${bodyHtml}`;
  const btn = document.getElementById("appModalSubmit");
  btn.textContent = submitLabel || t("save");
  btn.className = `btn ${danger ? "btn-danger" : "btn-brand"}`;
  submitHandler = onSubmit;
  modal.show();
  return document.getElementById("appModalBody");
}

export function confirmBox(message, { danger = true, label } = {}) {
  if (previewMode) { toast(t("preview_readonly"), "warning"); return Promise.resolve(false); }
  return new Promise((resolve) => {
    let done = false;
    openModal(t("confirm"), `<p class="mb-0">${esc(message)}</p>`, () => { done = true; resolve(true); }, { submitLabel: label || t("confirm"), danger, size: "md" });
    document.getElementById("appModal").addEventListener("hidden.bs.modal", () => { if (!done) resolve(false); }, { once: true });
  });
}

export class UserError extends Error {
  constructor(key) { super(key); this.userMessage = t(key); }
}

export const formData = (form) => Object.fromEntries(new FormData(form).entries());
