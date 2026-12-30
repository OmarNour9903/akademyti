import { db, fs } from "../firebase.js?v=20261230190627";
import { t } from "../i18n.js?v=20261230190627";
import { esc, toast, UserError, confirmBox, isPreview } from "../util.js?v=20261230190627";
import { col, ref, audit, session, DEFAULT_CODES, codeFormat, formatCode, resetCodeCache } from "../data.js?v=20261230190627";

const ENTITIES = [["students", "students"], ["courses", "courses"], ["instructors", "instructors"], ["employees", "employees"], ["groups", "groups_suffix"]];

export async function render(root) {
  const S = session();
  resetCodeCache();
  const fmts = {};
  for (const [k] of ENTITIES) fmts[k] = await codeFormat(k);
  const { loadAttPolicy } = await import("../ops.js?v=20261230190627");
  const { PORTAL_KEYS, loadVisibility } = await import("../visibility.js?v=20261230190627");
  const vis = await loadVisibility();
  const pol = await loadAttPolicy();
  const cats = (await fs.getDocs(col("expenseCategories"))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
  root.innerHTML = `<h1 class="h4 fw-bold mb-4">${t("settings")}</h1>
  <div class="row g-3">
    <div class="col-lg-5"><div class="card card-soft p-4 h-100">
      <h2 class="h6 fw-bold mb-3">${t("academy_info")}</h2>
      <label class="form-label">${t("academy_name")}</label>
      <div class="input-group"><input id="acName" class="form-control" value="${esc(S.tenant.name)}"><button id="saveName" class="btn btn-brand">${t("save")}</button></div>
    </div></div>
    <div class="col-lg-7"><div class="card card-soft p-4 h-100">
      <h2 class="h6 fw-bold mb-1">${t("expense_categories")}</h2>
      <p class="text-muted small">${t("expense_categories_hint")}</p>
      <div class="d-flex flex-wrap gap-2 mb-3" id="catList">${cats.map((c) => `<span class="badge text-bg-light fs-6 fw-normal">${esc(c.name)} <a href="#settings" class="text-danger ms-1" data-delcat="${c.id}" title="${t("delete")}" aria-label="${t("delete")}"><i class="bi bi-x"></i></a></span>`).join("") || `<span class="text-muted small">${t("no_data")}</span>`}</div>
      <div class="input-group"><input id="catName" class="form-control" placeholder="${t("category_ph")}"><button id="addCat" class="btn btn-outline-primary">${t("add")}</button></div>
    </div></div>
    <div class="col-12"><div class="card card-soft p-4" id="rentalBox"></div></div>
    <div class="col-12"><div class="card card-soft p-4" id="payMethodsBox"></div></div>
    <div class="col-12"><div class="card card-soft p-4">
      <h2 class="h6 fw-bold mb-1">${t("portal_settings")}</h2>
      <p class="text-muted small">${t("portal_settings_hint")}</p>
      <div class="row g-4">${["student", "instructor"].map((who) => `<div class="col-md-6">
        <h3 class="h6 fw-semibold mb-2">${t("pv_" + who)}</h3>
        ${PORTAL_KEYS[who].map(([k]) => `<div class="form-check form-switch mb-2">
          <input class="form-check-input pv-switch" type="checkbox" role="switch" id="pv_${who}_${k}" data-who="${who}" data-key="${k}" ${vis[who][k] ? "checked" : ""}>
          <label class="form-check-label" for="pv_${who}_${k}">${t("pv_" + who + "_" + k)}</label></div>`).join("")}
      </div>`).join("")}</div>
      <button id="savePortal" class="btn btn-brand mt-2">${t("save")}</button>
    </div></div>
    <div class="col-12"><div class="card card-soft p-4">
      <h2 class="h6 fw-bold mb-1">${t("att_policy")}</h2>
      <p class="text-muted small">${t("att_policy_hint")}</p>
      <div class="row g-3 align-items-end">
        <div class="col-sm-4"><label class="form-label" for="polLate">${t("late_credit")}</label><div class="input-group"><input id="polLate" type="number" min="0" max="100" step="5" class="form-control" value="${esc(pol.late)}"><span class="input-group-text">%</span></div></div>
        <div class="col-sm-4"><label class="form-label" for="polEarly">${t("early_credit")}</label><div class="input-group"><input id="polEarly" type="number" min="0" max="100" step="5" class="form-control" value="${esc(pol.early)}"><span class="input-group-text">%</span></div></div>
        <div class="col-sm-4"><label class="form-label" for="polLateAfter">${t("late_after")}</label><div class="input-group"><input id="polLateAfter" type="number" min="0" max="180" step="5" class="form-control" value="${esc(pol.lateAfter ?? 15)}"><span class="input-group-text">${t("minutes")}</span></div><div class="form-text">${t("late_after_hint")}</div></div>
        <div class="col-12"><button id="savePolicy" class="btn btn-brand">${t("save")}</button></div>
      </div>
    </div></div>
    <div class="col-12"><div class="card card-soft p-4">
      <h2 class="h6 fw-bold mb-1">${t("code_formats")}</h2>
      <p class="text-muted small">${t("code_formats_hint")}</p>
      <div class="table-responsive"><table class="table align-middle mb-3">
        <thead><tr><th></th><th>${t("code_prefix")}</th><th>${t("code_sep")}</th><th>${t("code_digits")}</th><th>${t("code_example")}</th></tr></thead>
        <tbody>${ENTITIES.map(([k, l]) => `<tr data-ent="${k}">
          <td class="fw-semibold">${t(l)}</td>
          <td><input class="form-control form-control-sm c-prefix" maxlength="8" value="${esc(fmts[k].prefix)}" dir="ltr"></td>
          <td><select class="form-select form-select-sm c-sep">${[["-", "-"], ["", t("no_sep")], ["/", "/"], [".", "."]].map(([v, lb]) => `<option value="${v}" ${fmts[k].sep === v ? "selected" : ""}>${esc(lb)}</option>`).join("")}</select></td>
          <td><input class="form-control form-control-sm c-digits" type="number" min="1" max="8" value="${esc(fmts[k].digits)}"></td>
          <td class="font-monospace c-example" dir="ltr"></td></tr>`).join("")}</tbody></table></div>
      <button id="saveCodes" class="btn btn-brand">${t("save")}</button>
    </div></div>
  </div>`;
  import("../rental-settings.js?v=20261230190627").then((m) => m.rentalSettings(root.querySelector("#rentalBox"))).catch((e) => console.error(e));
  Promise.all([import("../payreq.js?v=20261230190627"), import("../money.js?v=20261230190627")]).then(async ([pr, mo]) => pr.payMethodsSettings(root.querySelector("#payMethodsBox"), await mo.myTreasuries()));
  if (S.role === "admin" && !isPreview()) backupCard(root);
  const rows = [...root.querySelectorAll("tr[data-ent]")];
  const read = (tr) => ({ prefix: tr.querySelector(".c-prefix").value.trim().toUpperCase(), sep: tr.querySelector(".c-sep").value, digits: Math.min(8, Math.max(1, Number(tr.querySelector(".c-digits").value) || 1)) });
  const preview = () => rows.forEach((tr) => {
    const f = read(tr);
    tr.querySelector(".c-example").textContent = tr.dataset.ent === "groups" ? `${formatCode(read(rows[1]), 7)}${f.sep}${f.prefix}${String(3).padStart(f.digits, "0")}` : formatCode(f, 1);
  });
  rows.forEach((tr) => tr.querySelectorAll("input,select").forEach((el) => el.addEventListener("input", preview)));
  preview();
  const guard = () => { if (isPreview()) throw new UserError("preview_readonly"); };
  root.querySelector("#saveCodes").addEventListener("click", async () => {
    try {
      guard();
      const data = {};
      for (const tr of rows) {
        const f = read(tr);
        if (!/^[A-Z؀-ۿ0-9]{1,8}$/.test(f.prefix)) throw new UserError("err_code_prefix");
        data[tr.dataset.ent] = f;
      }
      const prefixes = ["students", "courses", "instructors", "employees"].map((k) => data[k].prefix);
      if (new Set(prefixes).size !== prefixes.length) throw new UserError("err_code_dupe");
      await fs.setDoc(ref("settings", "codes"), { ...data, updatedAt: fs.serverTimestamp() });
      await audit("update", "settings", "codes", t("code_formats"), null, data);
      resetCodeCache();
      toast(t("saved"));
    } catch (e) { toast(e.userMessage || t("err_generic"), "danger"); console.error(e); }
  });
  root.querySelector("#savePortal").addEventListener("click", async () => {
    try {
      guard();
      const data = { student: {}, instructor: {} };
      root.querySelectorAll(".pv-switch").forEach((el) => { data[el.dataset.who][el.dataset.key] = el.checked; });
      await fs.setDoc(ref("settings", "portal"), { ...data, updatedAt: fs.serverTimestamp() });
      await audit("update", "settings", "portal", t("portal_settings"), vis, data);
      toast(t("saved"));
    } catch (e) { toast(e.userMessage || t("err_generic"), "danger"); console.error(e); }
  });
  root.querySelector("#savePolicy").addEventListener("click", async () => {
    try {
      guard();
      const late = Number(root.querySelector("#polLate").value), early = Number(root.querySelector("#polEarly").value), lateAfter = Number(root.querySelector("#polLateAfter").value);
      if (![late, early].every((v) => Number.isFinite(v) && v >= 0 && v <= 100)) throw new UserError("err_percent");
      if (!(Number.isFinite(lateAfter) && lateAfter >= 0 && lateAfter <= 180)) throw new UserError("err_minutes");
      await fs.setDoc(ref("settings", "attendance"), { late, early, lateAfter, updatedAt: fs.serverTimestamp() });
      await audit("update", "settings", "attendance", t("att_policy"), { late: pol.late, early: pol.early, lateAfter: pol.lateAfter }, { late, early, lateAfter });
      toast(t("saved"));
    } catch (e) { toast(e.userMessage || t("err_generic"), "danger"); console.error(e); }
  });
  root.querySelector("#saveName").addEventListener("click", async () => {
    try {
      guard();
      const name = root.querySelector("#acName").value.trim();
      if (!name) throw new UserError("required");
      const batch = fs.writeBatch(db);
      batch.update(fs.doc(db, "tenants", S.tenant.id), { name });
      batch.set(ref("settings", "general"), { name }, { merge: true });
      await batch.commit();
      await audit("update", "settings", "general", name, { name: S.tenant.name }, { name });
      S.tenant.name = name;
      document.getElementById("tenantName").textContent = name;
      toast(t("saved"));
    } catch (e) { toast(e.userMessage || t("err_generic"), "danger"); console.error(e); }
  });
  root.querySelector("#addCat").addEventListener("click", async () => {
    try {
      guard();
      const name = root.querySelector("#catName").value.trim();
      if (!name) throw new UserError("required");
      const r = await fs.addDoc(col("expenseCategories"), { name, fixed: true, deleted: false, createdAt: fs.serverTimestamp() });
      await audit("create", "expenseCategories", r.id, name);
      render(root);
    } catch (e) { toast(e.userMessage || t("err_generic"), "danger"); console.error(e); }
  });
  root.querySelectorAll("[data-delcat]").forEach((a) => a.addEventListener("click", async (ev) => {
    ev.preventDefault();
    const c = cats.find((x) => x.id === a.dataset.delcat);
    if (!(await confirmBox(`${t("confirm_delete")} "${c.name}"؟`))) return;
    await fs.updateDoc(ref("expenseCategories", c.id), { deleted: true });
    await audit("delete", "expenseCategories", c.id, c.name);
    render(root);
  }));
}

// ===== نسخة احتياطية بزرار من المدير: ملف عنده + نسخة محفوظة عند المنصة =====
function backupCard(root) {
  root.querySelector("h1").insertAdjacentHTML("afterend", `<div class="card card-soft p-4 mb-3 d-flex flex-column flex-md-row align-items-md-center gap-3">
    <div class="flex-grow-1"><h2 class="h6 fw-bold mb-1"><i class="bi bi-cloud-arrow-down text-brand"></i> ${t("backup_title")}</h2>
      <p class="small text-muted mb-0">${t("backup_admin_hint")}</p></div>
    <div class="d-flex flex-column align-items-md-end gap-1"><button type="button" class="btn btn-brand btn-wide" id="adminBk"><i class="bi bi-download"></i> ${t("backup_download")}</button>
      <span class="small" id="adminBkMsg" role="status"></span></div></div>`);
  const btn = root.querySelector("#adminBk"), msg = root.querySelector("#adminBkMsg");
  btn.addEventListener("click", async () => {
    const S = session();
    btn.disabled = true; msg.className = "small text-muted"; msg.textContent = t("backing_up") + "…";
    try {
      const B = await import("../backup.js?v=20261230190627");
      const { json } = await B.makeBackup(S.tenant.id, { kind: "admin", by: S.profile.name || "", withPayload: true });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.download = `backup-${S.tenant.name}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      await audit("create", "backups", "", t("backup_title"));
      msg.className = "small text-success fw-semibold"; msg.textContent = t("backup_admin_done");
    } catch (e) { console.error(e); msg.className = "small text-danger"; msg.textContent = `${t("err_generic")} (${e.code || e.message})`; }
    btn.disabled = false;
  });
}
