// الدفع أونلاين: طرق الدفع (المدير بيحددها)، طلب دفع من الطالب بصورة التحويل، ومراجعة الأكاديمية
import { db, fs } from "./firebase.js?v=20261230190627";
import { t } from "./i18n.js?v=20261230190627";
import { esc, toast, openModal, UserError, safeImg } from "./util.js?v=20261230190627";
import { col, ref, audit, session } from "./data.js?v=20261230190627";
import { can } from "./perms.js?v=20261230190627";
import { fmtMoney } from "./crud.js?v=20261230190627";
import { enrollmentTotals, openPayment, today } from "./enroll.js?v=20261230190627";
import { notifyStudent } from "./notify.js?v=20261230190627";

export const PAY_TYPES = ["instapay", "transfer", "vodafone", "cash"];
const TYPE_ICON = { instapay: "bi-lightning-charge", transfer: "bi-bank", vodafone: "bi-phone", cash: "bi-cash-coin" };
const NUM_LABEL = { instapay: "pm_instapay_addr", transfer: "pm_account_no", vodafone: "pm_wallet_no", cash: "" };
const rid = () => Math.random().toString(36).slice(2, 10);

export async function loadPayMethods({ activeOnly = true } = {}) {
  try {
    const s = await fs.getDoc(ref("settings", "paymentMethods"));
    const list = (s.exists() && s.data().list) || [];
    return activeOnly ? list.filter((m) => m.active !== false) : list;
  } catch (e) { return []; }
}

// ===== الإعدادات: المدير بيضيف ويعدّل طرق الدفع =====
export async function payMethodsSettings(box, treasuries) {
  const list = await loadPayMethods({ activeOnly: false });
  const reload = () => payMethodsSettings(box, treasuries);
  box.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2 mb-1"><h2 class="h6 fw-bold mb-0">${t("pay_methods")}</h2>
      <button class="btn btn-sm btn-brand ms-auto" id="addPm" type="button"><i class="bi bi-plus-lg"></i> ${t("add_pay_method")}</button></div>
    <p class="text-muted small">${t("pay_methods_hint")}</p>
    ${list.length ? `<div class="row g-2">${list.map((m) => `<div class="col-md-6"><div class="pm-card ${m.active === false ? "is-off" : ""}">
      <i class="bi ${TYPE_ICON[m.type]} pm-icon"></i>
      <div class="flex-grow-1 min-w-0"><div class="fw-semibold">${esc(m.title)} ${m.active === false ? `<span class="badge text-bg-light">${t("st_paused")}</span>` : ""}</div>
        <div class="small text-muted">${t("m_" + m.type)}${m.accountName ? ` · ${esc(m.accountName)}` : ""}${m.number ? ` · <bdi dir="ltr">${esc(m.number)}</bdi>` : ""}</div></div>
      <button class="btn btn-sm btn-outline-secondary" data-pm-edit="${m.id}" type="button" aria-label="${t("edit")}"><i class="bi bi-pencil-square"></i></button>
      <button class="btn btn-sm btn-outline-danger" data-pm-del="${m.id}" type="button" aria-label="${t("delete")}"><i class="bi bi-trash3"></i></button>
    </div></div>`).join("")}</div>` : `<p class="text-muted small mb-0">${t("no_pay_methods")}</p>`}`;
  // change(cur) بياخد آخر قايمة متسجلة ويرجع الجديدة، عشان حفظتين ورا بعض ما يكتبوش فوق بعض
  const save = async (change, label, before, after) => {
    const r = ref("settings", "paymentMethods");
    await fs.runTransaction(db, async (tx) => {
      const snap = await tx.get(r);
      const cur = (snap.exists() && snap.data().list) || [];
      tx.set(r, { list: change(cur), updatedAt: fs.serverTimestamp() });
    });
    await audit("update", "settings", "paymentMethods", `${t("pay_methods")} — ${label}`, before, after);
    toast(t("saved"));
    reload();
  };
  box.querySelector("#addPm").addEventListener("click", () => openPmForm(null, treasuries, (m) => save((cur) => [...cur, m], m.title, null, m)));
  box.querySelectorAll("[data-pm-edit]").forEach((b) => b.addEventListener("click", () => {
    const old = list.find((x) => x.id === b.dataset.pmEdit);
    openPmForm(old, treasuries, (m) => save((cur) => cur.map((x) => (x.id === m.id ? m : x)), m.title, old, m));
  }));
  box.querySelectorAll("[data-pm-del]").forEach((b) => b.addEventListener("click", async () => {
    const old = list.find((x) => x.id === b.dataset.pmDel);
    const { confirmBox } = await import("./util.js?v=20261230190627");
    if (!(await confirmBox(`${t("confirm_delete")} "${old.title}"؟`))) return;
    save((cur) => cur.filter((x) => x.id !== old.id), `${t("delete")} ${old.title}`, old, null);
  }));
}

function openPmForm(m, treasuries, onSave) {
  const v = (k, d = "") => esc(m ? m[k] ?? d : d);
  const html = `<div class="row g-3">
    <div class="col-md-5"><label class="form-label" for="pmType">${t("pm_type")}</label><select id="pmType" name="type" class="form-select">${PAY_TYPES.map((x) => `<option value="${x}" ${m && m.type === x ? "selected" : ""}>${t("m_" + x)}</option>`).join("")}</select></div>
    <div class="col-md-7"><label class="form-label" for="pmTitle">${t("pm_title")} <span class="text-danger">*</span></label><input id="pmTitle" name="title" class="form-control" required value="${v("title")}" placeholder="${t("pm_title_ph")}"></div>
    <div class="col-md-6 pm-f pm-acc"><label class="form-label" for="pmAcc">${t("pm_account_name")}</label><input id="pmAcc" name="accountName" class="form-control" value="${v("accountName")}"></div>
    <div class="col-md-6 pm-f pm-num"><label class="form-label" for="pmNum" id="pmNumLabel">${t("pm_account_no")}</label><input id="pmNum" name="number" class="form-control" dir="ltr" value="${v("number")}"></div>
    <div class="col-md-6 pm-f pm-bank"><label class="form-label" for="pmBank">${t("pm_bank_name")}</label><input id="pmBank" name="bankName" class="form-control" value="${v("bankName")}"></div>
    <div class="col-md-6 pm-f pm-bank"><label class="form-label" for="pmIban">IBAN</label><input id="pmIban" name="iban" class="form-control" dir="ltr" value="${v("iban")}"></div>
    <div class="col-12"><label class="form-label" for="pmNotes">${t("pm_instructions")}</label><textarea id="pmNotes" name="notes" rows="2" class="form-control" placeholder="${t("pm_instructions_ph")}">${v("notes")}</textarea></div>
    <div class="col-md-7"><label class="form-label" for="pmTr">${t("pm_treasury")}</label><select id="pmTr" name="treasuryId" class="form-select"><option value="">—</option>${treasuries.map((x) => `<option value="${x.id}" ${m && m.treasuryId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select><div class="form-text">${t("pm_treasury_hint")}</div></div>
    <div class="col-md-5 d-flex align-items-center"><div class="form-check form-switch mt-3"><input class="form-check-input" type="checkbox" role="switch" id="pmActive" name="active" ${!m || m.active !== false ? "checked" : ""}><label class="form-check-label" for="pmActive">${t("pm_active")}</label></div></div>
  </div>`;
  const body = openModal(m ? `${t("edit")} — ${m.title}` : t("add_pay_method"), html, async (form) => {
    const type = form.type.value, title = form.title.value.trim();
    if (!title) throw new UserError("required");
    const out = { id: m ? m.id : rid(), type, title, accountName: form.accountName.value.trim(), number: form.number.value.trim(),
      bankName: type === "transfer" ? form.bankName.value.trim() : "", iban: type === "transfer" ? form.iban.value.trim() : "",
      notes: form.notes.value.trim(), treasuryId: form.treasuryId.value, active: form.active.checked };
    if (type !== "cash" && !out.number) throw new UserError("pm_number_needed");
    await onSave(out);
  }, { size: "md" });
  const sync = () => {
    const type = body.querySelector("#pmType").value;
    body.querySelectorAll(".pm-bank").forEach((el) => el.classList.toggle("d-none", type !== "transfer"));
    body.querySelectorAll(".pm-num, .pm-acc").forEach((el) => el.classList.toggle("d-none", type === "cash"));
    if (NUM_LABEL[type]) body.querySelector("#pmNumLabel").textContent = t(NUM_LABEL[type]);
  };
  body.querySelector("#pmType").addEventListener("change", sync);
  sync();
}

// ===== صورة التحويل: بتتصغر في المتصفح قبل ما تترفع (على الخطة المجانية بتتخزن في قاعدة البيانات) =====
export async function compressImage(file) {
  if (!file || !file.type.startsWith("image/")) throw new UserError("proof_not_image");
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new UserError("proof_not_image");
  let max = 1400, q = 0.8, out = "";
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    out = c.toDataURL("image/jpeg", q);
    if (out.length < 650000) return out;
    max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.1);
  }
  throw new UserError("proof_too_big");
}

// ===== الطالب: ادفع أونلاين (خطوتين: الطرق والمبلغ، وبعدين صورة التحويل) =====
const methodHtml = (m, checked) => `<label class="pm-option">
  <input type="radio" name="method" value="${m.id}" class="form-check-input mt-1" ${checked ? "checked" : ""}>
  <span class="flex-grow-1 min-w-0">
    <span class="d-flex align-items-center gap-2 fw-semibold"><i class="bi ${TYPE_ICON[m.type]} text-brand"></i> ${esc(m.title)}</span>
    ${m.type === "cash" ? "" : `<span class="pm-details">
      ${m.accountName ? `<span><span class="text-muted">${t("pm_account_name")}:</span> ${esc(m.accountName)}</span>` : ""}
      ${m.bankName ? `<span><span class="text-muted">${t("pm_bank_name")}:</span> ${esc(m.bankName)}</span>` : ""}
      ${m.number ? `<span><span class="text-muted">${t(NUM_LABEL[m.type])}:</span> <bdi dir="ltr" class="fw-semibold">${esc(m.number)}</bdi> <button type="button" class="btn btn-link btn-sm p-0 align-baseline" data-copy="${esc(m.number)}">${t("copy")}</button></span>` : ""}
      ${m.iban ? `<span><span class="text-muted">IBAN:</span> <bdi dir="ltr">${esc(m.iban)}</bdi> <button type="button" class="btn btn-link btn-sm p-0 align-baseline" data-copy="${esc(m.iban)}">${t("copy")}</button></span>` : ""}
    </span>`}
    ${m.notes ? `<span class="small text-muted d-block mt-1 pre-line">${esc(m.notes)}</span>` : ""}
  </span></label>`;

export function openPayOnline(e, stu, methods, done) {
  const money = enrollmentTotals(e);
  const next = (e.installments || []).find((i) => (i.paid || 0) < i.amount);
  const suggest = next ? Math.round((next.amount - (next.paid || 0)) * 100) / 100 : money.remaining;
  const online = methods.filter((m) => m.type !== "cash");
  const cash = methods.filter((m) => m.type === "cash");
  let step = 1;
  const html = `<div id="payStep1">
      <p class="small mb-2"><b>${esc(e.courseName)}</b> <bdi class="code-chip">${esc(e.groupCode)}</bdi> — ${t("left")}: <b class="text-danger">${fmtMoney(money.remaining)}</b></p>
      <label class="form-label" for="payAmt">${t("amount_to_pay")} <span class="text-danger">*</span></label>
      <input id="payAmt" name="amount" type="number" min="1" max="${money.remaining}" step="any" class="form-control mb-3" value="${suggest}" required>
      <div class="form-label">${t("choose_pay_method")}</div>
      <div class="d-grid gap-2">${online.map((m, i) => methodHtml(m, i === 0)).join("")}</div>
      ${cash.length ? `<div class="alert alert-light border small mt-3 mb-0"><i class="bi bi-cash-coin"></i> ${cash.map((m) => `<b>${esc(m.title)}</b>${m.notes ? `: ${esc(m.notes)}` : ""}`).join("<br>")}</div>` : ""}
      <p class="small text-muted mt-3 mb-0">${t("pay_step1_note")}</p>
    </div>
    <div id="payStep2" class="d-none">
      <div class="alert alert-success small" id="paySummary"></div>
      <label class="form-label" for="payProof">${t("upload_proof")} <span class="text-danger">*</span></label>
      <input id="payProof" name="proof" type="file" accept="image/*" class="form-control mb-2">
      <img id="proofPreview" class="proof-preview d-none" alt="">
      <div class="row g-3 mt-1">
        <div class="col-md-6"><label class="form-label" for="payRef">${t("transfer_ref")}</label><input id="payRef" name="ref" class="form-control" dir="ltr"></div>
        <div class="col-md-6"><label class="form-label" for="payNote">${t("notes")}</label><input id="payNote" name="note" class="form-control"></div>
      </div>
    </div>`;
  let image = "";
  const body = openModal(t("pay_online"), html, async (form) => {
    const amount = Math.round(Number(form.amount.value) * 100) / 100;
    const m = online.find((x) => x.id === (form.querySelector("input[name=method]:checked") || {}).value);
    if (step === 1) {
      if (!(amount > 0) || amount > money.remaining + 0.001) throw new UserError("err_pay_amount");
      if (!m) throw new UserError("choose_pay_method");
      step = 2;
      body.querySelector("#payStep1").classList.add("d-none");
      body.querySelector("#payStep2").classList.remove("d-none");
      body.querySelector("#paySummary").innerHTML = `${t("you_paid")} <b>${fmtMoney(amount)}</b> ${t("via")} <b>${esc(m.title)}</b>`;
      document.getElementById("appModalSubmit").textContent = t("send_for_review");
      return false;
    }
    if (!image) throw new UserError("proof_needed");
    const pRef = fs.doc(col("paymentProofs")), rRef = fs.doc(col("paymentRequests"));
    const batch = fs.writeBatch(db);
    batch.set(pRef, { studentId: stu.id, requestId: rRef.id, image, createdAt: fs.serverTimestamp() });
    batch.set(rRef, {
      studentId: stu.id, studentCode: stu.code || "", studentName: stu.name || "", enrollmentId: e.id, courseId: e.courseId, courseName: e.courseName, groupId: e.groupId, groupCode: e.groupCode,
      amount, methodId: m.id, methodType: m.type, methodTitle: m.title, treasuryId: m.treasuryId || "", ref: form.ref.value.trim(), note: form.note.value.trim(),
      proofId: pRef.id, status: "pending", date: today(), createdAt: fs.serverTimestamp()
    });
    await batch.commit();
    await audit("create", "paymentRequests", rRef.id, `${stu.code} — ${t("pay_request")} ${amount}`, null, { amount, method: m.title, course: e.courseName });
    toast(t("pay_request_sent"));
    done();
  }, { size: "md", submitLabel: t("i_paid") });
  body.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault();
    navigator.clipboard?.writeText(b.dataset.copy).then(() => toast(t("copied")), () => {});
  }));
  body.querySelector("#payProof").addEventListener("change", async (ev) => {
    image = "";
    const img = body.querySelector("#proofPreview");
    img.classList.add("d-none");
    try {
      image = await compressImage(ev.target.files[0]);
      img.src = image; img.classList.remove("d-none");
    } catch (err) { toast(err.userMessage || t("err_generic"), "danger"); ev.target.value = ""; }
  });
}

export const reqBadge = (s) => `<span class="badge pr-${s}">${t("pr_" + s)}</span>`;

// طلبات الطالب لاشتراك معيّن (في بوابته)
export function studentRequestsHtml(list) {
  if (!list.length) return "";
  return `<h3 class="h6 fw-semibold mt-4 mb-2">${t("pay_requests")}</h3><div class="table-responsive"><table class="table table-sm align-middle mb-0">
    <thead><tr><th>${t("date")}</th><th>${t("amount")}</th><th>${t("pay_method")}</th><th>${t("status")}</th></tr></thead>
    <tbody>${list.map((r) => `<tr><td dir="ltr" class="text-end">${esc(r.date)}</td><td class="fw-semibold">${fmtMoney(r.amount)}</td><td class="small">${esc(r.methodTitle)}</td>
      <td>${reqBadge(r.status)}${r.status === "rejected" && r.rejectReason ? `<div class="small text-danger mt-1">${esc(r.rejectReason)}</div>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
}

// ===== الأكاديمية: مراجعة الطلبات =====
let reqFilter = "pending";
export async function requestsTab(box, reload) {
  const S = session();
  const { loadBranches, activeBranchIds, inScope } = await import("./branches.js?v=20261230190627");
  await loadBranches();
  let gOk = null;
  if (activeBranchIds()) gOk = new Set((await fs.getDocs(col("groups"))).docs.filter((d) => inScope(d.data(), { onlineFree: true })).map((d) => d.id));
  const all = (await fs.getDocs(col("paymentRequests"))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !gOk || gOk.has(r.groupId))
    .sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0));
  const list = reqFilter === "pending" ? all.filter((r) => r.status === "pending") : all;
  const canAct = can(S, "payments", "add");
  box.innerHTML = `<div class="d-flex flex-wrap gap-2 mb-3">
      <button type="button" class="cf-btn ${reqFilter === "pending" ? "active" : ""}" data-rf="pending">${t("pr_pending")} (${all.filter((r) => r.status === "pending").length})</button>
      <button type="button" class="cf-btn ${reqFilter === "all" ? "active" : ""}" data-rf="all">${t("all")}</button></div>
    <div class="card card-soft">${list.length ? `<div class="table-responsive"><table class="table align-middle mb-0">
      <thead><tr><th>${t("date")}</th><th>${t("student")}</th><th>${t("course")}</th><th>${t("amount")}</th><th>${t("pay_method")}</th><th>${t("status")}</th><th></th></tr></thead>
      <tbody>${list.map((r) => `<tr>
        <td dir="ltr" class="text-end text-nowrap">${esc(r.date)}</td>
        <td><a href="#student/${r.studentId}">${esc(r.studentCode)} ${esc(r.studentName)}</a></td>
        <td class="small">${esc(r.courseName)} <bdi class="code-chip">${esc(r.groupCode)}</bdi></td>
        <td class="fw-semibold">${fmtMoney(r.amount)}</td>
        <td class="small">${esc(r.methodTitle)}${r.ref ? `<div class="text-muted" dir="ltr">${esc(r.ref)}</div>` : ""}</td>
        <td>${reqBadge(r.status)}${r.reviewedBy ? `<div class="small text-muted">${esc(r.reviewedBy)}</div>` : ""}${r.rejectReason ? `<div class="small text-danger">${esc(r.rejectReason)}</div>` : ""}</td>
        <td class="text-end text-nowrap">
          <button type="button" class="btn btn-sm btn-wide btn-outline-secondary" data-proof="${r.id}"><i class="bi bi-image"></i> ${t("view_proof")}</button>
          ${canAct && r.status === "pending" ? `<button type="button" class="btn btn-sm btn-wide btn-success" data-approve="${r.id}"><i class="bi bi-check2"></i> ${t("approve")}</button>
            <button type="button" class="btn btn-sm btn-wide btn-outline-danger" data-reject="${r.id}"><i class="bi bi-x"></i> ${t("reject")}</button>` : ""}
        </td></tr>`).join("")}</tbody></table></div>` : `<p class="text-muted p-4 mb-0">${t(reqFilter === "pending" ? "no_pending_requests" : "no_data")}</p>`}</div>`;
  box.querySelectorAll("[data-rf]").forEach((b) => b.addEventListener("click", () => { reqFilter = b.dataset.rf; requestsTab(box, reload); }));
  const find = (id) => all.find((r) => r.id === id);
  box.querySelectorAll("[data-proof]").forEach((b) => b.addEventListener("click", () => openProof(find(b.dataset.proof))));
  box.querySelectorAll("[data-approve]").forEach((b) => b.addEventListener("click", () => approveRequest(find(b.dataset.approve), () => requestsTab(box, reload))));
  box.querySelectorAll("[data-reject]").forEach((b) => b.addEventListener("click", () => rejectRequest(find(b.dataset.reject), () => requestsTab(box, reload))));
}

async function openProof(r) {
  const body = openModal(`${t("proof")} — ${r.studentCode} — ${fmtMoney(r.amount)}`, `<div class="text-center py-4"><div class="spinner-border"></div></div>`, () => {}, { size: "lg", submitLabel: t("close"), noCancel: true });
  const s = await fs.getDoc(ref("paymentProofs", r.proofId)).catch(() => null);
  body.innerHTML = s && s.exists()
    ? `<p class="small mb-2">${esc(r.methodTitle)}${r.ref ? ` · ${t("transfer_ref")}: <bdi dir="ltr">${esc(r.ref)}</bdi>` : ""}${r.note ? ` · ${esc(r.note)}` : ""}</p>${safeImg(s.data().image) ? `<img src="${esc(safeImg(s.data().image))}" class="proof-full" alt="${t("proof")}">` : `<p class="text-danger">${t("err_generic")}</p>`}`
    : `<p class="text-muted">${t("no_data")}</p>`;
}

// صورة التحويل بتفضل محفوظة بعد الموافقة: بتتفتح من الدفعة نفسها (في الدفعات عند الأكاديمية وعند الطالب)
export async function proofOfPayment(p) {
  let r = null;
  if (p.requestId) {
    const s = await fs.getDoc(ref("paymentRequests", p.requestId)).catch(() => null);
    if (s && s.exists()) r = { id: s.id, ...s.data() };
  }
  if (!r && p.proofId) r = { proofId: p.proofId, studentCode: p.studentCode, amount: p.amount, methodTitle: t("m_" + p.method) };
  if (!r) { toast(t("no_proof"), "warning"); return; }
  if (p.proofId) r.proofId = p.proofId;
  openProof(r);
}

async function approveRequest(r, done) {
  const s = await fs.getDoc(ref("enrollments", r.enrollmentId));
  if (!s.exists()) { toast(t("not_found"), "warning"); return; }
  const e = { id: s.id, ...s.data() };
  if (e.status !== "active") { toast(t("enrollment_not_active"), "warning"); return; }
  openPayment(e, done, { amount: r.amount, method: r.methodType, treasuryId: r.treasuryId, notes: `${t("pay_request")}${r.ref ? ` — ${r.ref}` : ""}`, requestId: r.id, proofId: r.proofId || "" });
}

function rejectRequest(r, done) {
  openModal(t("reject"), `<p class="mb-2">${esc(r.studentCode)} ${esc(r.studentName)} — <b>${fmtMoney(r.amount)}</b> — ${esc(r.methodTitle)}</p>
    <label class="form-label" for="rjReason">${t("reject_reason")} <span class="text-danger">*</span></label><input id="rjReason" name="reason" class="form-control" required placeholder="${t("reject_reason_ph")}">`, async (form) => {
    const reason = form.reason.value.trim();
    if (!reason) throw new UserError("required");
    const S = session();
    await fs.updateDoc(ref("paymentRequests", r.id), { status: "rejected", rejectReason: reason, reviewedBy: S.profile.name || "", reviewedByUid: S.user.uid, reviewedAt: fs.serverTimestamp() });
    await audit("update", "paymentRequests", r.id, `${r.studentCode} — ${t("reject")} ${r.amount}`, { status: "pending" }, { status: "rejected", reason });
    notifyStudent(r.studentId, "pay_rejected", { amount: fmtMoney(r.amount), course: r.courseName, reason }, `#course/${r.enrollmentId}`);
    toast(t("saved"));
    done();
  }, { size: "md", danger: true, submitLabel: t("reject") });
}

export async function pendingCount() {
  try { return (await fs.getCountFromServer(fs.query(col("paymentRequests"), fs.where("status", "==", "pending")))).data().count; } catch (e) { return 0; }
}
