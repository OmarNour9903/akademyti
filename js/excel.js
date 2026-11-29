// تصدير Excel بمكتبة SheetJS (بتتحمل أول مرة بس لما حد يدوس تصدير)
import { t, currentLang } from "./i18n.js?v=20261129192909";
import { toast } from "./util.js?v=20261129192909";

const SRC = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
let loading = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  loading = loading || new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = SRC; s.onload = () => res(window.XLSX); s.onerror = () => { loading = null; rej(new Error("xlsx")); };
    document.head.appendChild(s);
  });
  return loading;
}

// "1,500 ج.م" أو "75%" بتتحول لرقم عشان Excel يقدر يجمعها
export function cellValue(text) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  const m = s.match(/^(-?[\d,]+(?:\.\d+)?)\s*(ج\.م|EGP|جنيه)?$/);
  if (!m) return s;
  // أرقام الموبايل والأكواد (بتبدأ بصفر أو طويلة) بتفضل نص عشان الصفر ما يضيعش
  const digits = m[1].replace(/[-,.]/g, "");
  if (!m[2] && (/^0/.test(m[1]) || digits.length >= 9)) return s;
  return Number(m[1].replace(/,/g, ""));
}

// الجدول من الصفحة → صفوف (الأعمدة اللي من غير عنوان زي الأزرار بتتشال)
export function tableRows(table) {
  const heads = [...table.querySelectorAll(":scope > thead th")].map((th) => th.textContent.trim());
  const keep = heads.map((h, i) => (h ? i : -1)).filter((i) => i >= 0);
  const rows = [keep.map((i) => heads[i])];
  table.querySelectorAll(":scope > tbody > tr").forEach((tr) => {
    const cells = [...tr.children];
    if (cells.length < heads.length) return;
    rows.push(keep.map((i) => cellValue(cells[i].textContent)));
  });
  return rows;
}

const sheetName = (s, i) => (String(s || "").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || `Sheet${i + 1}`);

// sheets: [{ name, rows: [[...], ...] }]
export async function exportXlsx(filename, sheets) {
  const list = sheets.filter((s) => s.rows && s.rows.length > 1);
  if (!list.length) { toast(t("nothing_to_export"), "warning"); return; }
  let X;
  try { X = await loadXlsx(); } catch (e) { toast(t("err_excel_load"), "danger"); return; }
  const wb = X.utils.book_new();
  const used = new Set();
  list.forEach((s, i) => {
    const ws = X.utils.aoa_to_sheet(s.rows);
    ws["!cols"] = s.rows[0].map((_, c) => ({ wch: Math.min(45, Math.max(8, ...s.rows.map((r) => String(r[c] ?? "").length + 2))) }));
    let name = sheetName(s.name, i);
    while (used.has(name)) name = sheetName(`${name.slice(0, 28)} ${i + 1}`, i);
    used.add(name);
    X.utils.book_append_sheet(wb, ws, name);
  });
  wb.Workbook = { Views: [{ RTL: currentLang() !== "en" }] };
  X.writeFile(wb, `${String(filename).replace(/[\\/:*?"<>|]/g, "-")}.xlsx`);
}

// كل الجداول اللي في جزء من الصفحة، كل جدول في شيت (اسمه من أقرب عنوان قبله)
export function exportTables(filename, scope) {
  const tables = [...scope.querySelectorAll("table.table")].filter((tb) => !tb.closest(".d-none"));
  const sheets = tables.map((tb, i) => {
    const sec = tb.closest(".card, .enroll-card, .eval-card, section") || scope;
    const h = sec.querySelector("h2, h3, h6");
    return { name: h ? h.textContent.trim() : `${filename} ${i + 1}`, rows: tableRows(tb) };
  });
  return exportXlsx(filename, sheets);
}

export const excelBtn = (id = "xlsBtn") => `<button type="button" class="btn btn-sm btn-outline-success btn-wide" id="${id}"><i class="bi bi-file-earmark-excel"></i> ${t("export_excel")}</button>`;
