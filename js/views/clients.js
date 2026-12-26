// العملاء (للحجوزات والـ Workspace): كود CL-0001، الاسم، النوع، الموبايل، ملاحظات
// clientPicker: اختيار عميل موجود (بالاسم/الكود/الموبايل) أو إضافة عميل جديد من نفس الفورم
import { fs } from "../firebase.js?v=20261226171117";
import { t } from "../i18n.js?v=20261226171117";
import { esc, UserError } from "../util.js?v=20261226171117";
import { col, ref, audit, nextEntityCode, session } from "../data.js?v=20261226171117";
import { can } from "../perms.js?v=20261226171117";
import { crudView } from "../crud.js?v=20261226171117";

export const KINDS = ["student", "teacher", "doctor", "company", "other"];
export const kindLabel = (c) => (c.kind === "other" && c.kindOther ? c.kindOther : t("rn_kind_" + (c.kind || "other")));

export const view = crudView({
  coll: "clients", title: "clients", addLabel: "rn_add_client", codeEntity: "clients",
  fields: async () => [
    { name: "name", label: "name", required: true },
    { name: "phone", label: "phone", ltr: true, type: "tel" },
    { name: "kind", label: "rn_client_kind", type: "select", default: "other", options: KINDS.map((k) => ({ value: k, label: t("rn_kind_" + k) })) },
    { name: "kindOther", label: "rn_kind_other_ph" },
    { name: "notes", label: "notes", type: "textarea", col: "col-12" }
  ],
  prepare: (data) => ({ ...data, kindOther: data.kind === "other" ? (data.kindOther || "").trim() : "", status: "active" }),
  columns: [
    { key: "code", label: "code", render: (x) => `<span class="badge text-bg-light font-monospace">${esc(x.code)}</span>` },
    { key: "name", label: "name", render: (x) => `<span class="fw-semibold">${esc(x.name)}</span>` },
    { key: "phone", label: "phone", render: (x) => (x.phone ? `<bdi dir="ltr">${esc(x.phone)}</bdi>` : "-") },
    { key: "kind", label: "rn_client_kind", render: (x) => esc(kindLabel(x)) },
    { key: "notes", label: "notes", sm: false }
  ]
});
export const render = (root) => view.render(root);

let cache = null;
export async function loadClients(force = false) {
  if (cache && !force) return cache;
  const snap = await fs.getDocs(col("clients")).catch(() => ({ docs: [] }));
  cache = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
  return cache;
}
const optText = (c) => `${c.code} · ${c.name}${c.phone ? " · " + c.phone : ""}`;

// HTML لاختيار العميل (بيتحط جوه row g-3)
export async function clientPickerHtml(pre = {}) {
  const list = await loadClients(true);
  const cur = pre.clientId ? list.find((c) => c.id === pre.clientId) : null;
  return `<div class="col-12"><label class="form-label" for="cpPick">${t("rn_client")} <span class="text-danger">*</span></label>
      <input id="cpPick" name="cpPick" class="form-control" list="cpList" autocomplete="off" placeholder="${t("rn_client_ph")}" value="${esc(cur ? optText(cur) : "")}">
      <datalist id="cpList">${list.map((c) => `<option value="${esc(optText(c))}"></option>`).join("")}</datalist>
      <div class="form-text" id="cpHint"></div></div>
    <div class="col-12 d-none" id="cpNew"><div class="cp-new row g-2">
      <div class="col-md-5"><label class="form-label" for="cpName">${t("rn_new_client_name")}</label><input id="cpName" name="cpName" class="form-control"></div>
      <div class="col-md-3"><label class="form-label" for="cpPhone">${t("phone")}</label><input id="cpPhone" name="cpPhone" type="tel" dir="ltr" class="form-control"></div>
      <div class="col-md-4"><label class="form-label" for="cpKind">${t("rn_client_kind")}</label><select id="cpKind" name="cpKind" class="form-select">${KINDS.map((k) => `<option value="${k}">${t("rn_kind_" + k)}</option>`).join("")}</select></div>
      <div class="col-12 d-none" id="cpOtherBox"><input name="cpKindOther" class="form-control" placeholder="${t("rn_kind_other_ph")}"></div>
    </div></div>`;
}

// بيربط الفورم، وبيرجع resolve() اللي بتجيب العميل (أو بتعمل عميل جديد)
export function bindClientPicker(form, onPick) {
  const S = session();
  const pick = form.querySelector("#cpPick"), box = form.querySelector("#cpNew"), hint = form.querySelector("#cpHint");
  const find = () => (cache || []).find((c) => optText(c) === pick.value.trim());
  const sync = () => {
    const c = find(), typed = pick.value.trim();
    const isNew = !c && typed.length > 0;
    box.classList.toggle("d-none", !isNew);
    hint.textContent = isNew ? (can(S, "clients", "add") ? t("rn_client_new_hint") : t("rn_client_no_add")) : "";
    if (isNew && !form.cpName.value) form.cpName.value = typed;
    if (c && onPick) onPick(c);
  };
  pick.addEventListener("input", sync);
  pick.addEventListener("change", sync);
  form.cpKind.addEventListener("change", () => form.querySelector("#cpOtherBox").classList.toggle("d-none", form.cpKind.value !== "other"));
  return async function resolve() {
    const c = find();
    if (c) return { clientId: c.id, clientCode: c.code, clientName: c.name, phone: c.phone || "" };
    const name = (form.cpName.value || "").trim();
    if (!pick.value.trim() || !name) throw new UserError("rn_err_client");
    if (!can(S, "clients", "add")) throw new UserError("rn_client_no_add");
    const code = await nextEntityCode("clients");
    const kind = form.cpKind.value;
    const data = { code, name, phone: (form.cpPhone.value || "").trim(), kind, kindOther: kind === "other" ? (form.cpKindOther.value || "").trim() : "", notes: "", status: "active", deleted: false };
    const r = fs.doc(col("clients"));
    await fs.setDoc(r, { ...data, createdAt: fs.serverTimestamp() });
    await audit("create", "clients", r.id, `${code} ${name}`, null, data);
    cache = null;
    return { clientId: r.id, clientCode: code, clientName: name, phone: data.phone };
  };
}
export const clientRef = (id) => ref("clients", id);
