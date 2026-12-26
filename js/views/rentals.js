// تأجير القاعات والـ Workspace: جدول القاعات، الحجوزات (عربون/تكرار/إلغاء واسترداد)، وتسجيل دخول وخروج الـ Workspace
import { fs, db } from "../firebase.js?v=20261226171117";
import { t } from "../i18n.js?v=20261226171117";
import { esc, toast, openModal, UserError, fill } from "../util.js?v=20261226171117";
import { col, ref, audit, session, nextEntityCode } from "../data.js?v=20261226171117";
import { can, hasSpecial } from "../perms.js?v=20261226171117";
import { infoGrid, getOne, fmtMoney } from "../crud.js?v=20261226171117";
import { myTreasuries, recordTx } from "../money.js?v=20261226171117";
import { loadBranches, toMin, fromMin, myBranchIds } from "../branches.js?v=20261226171117";
import { loadRental, hoursOf, hoursBetween, wsAmount, round2, roomBusyAt } from "../rental.js?v=20261226171117";
import { renderSchedule, t12 } from "../roomschedule.js?v=20261226171117";
import { clientPickerHtml, bindClientPicker } from "./clients.js?v=20261226171117";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const nowHm = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const addDaysIso = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.deleted);
const rest = (x) => round2((x.amount || 0) - (x.paid || 0));

let tab = "";
// النافذة بتستخدم نفس الفورم كل مرة: نمسح علامات التأكيد القديمة
const freshForm = () => { const f = document.getElementById("appModalForm"); delete f.dataset.okSig; delete f.dataset.fullOk; return f; };
let bkFrom = "", bkTo = "", bkStatus = "active";

function treasurySelect(list, name = "treasuryId") {
  return `<select name="${name}" class="form-select">${list.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select>`;
}
const bkBadge = (b) => b.status === "cancelled" ? `<span class="badge text-bg-danger">${t("st_cancelled")}</span>`
  : rest(b) <= 0 ? `<span class="badge text-bg-success">${t("rn_fully_paid")}</span>`
  : (b.paid || 0) > 0 ? `<span class="badge text-bg-warning">${t("rn_partly_paid")}</span>` : `<span class="badge text-bg-light">${t("rn_unpaid")}</span>`;

export async function render(root) {
  const S = session();
  const c = await loadRental(true);
  const tabs = [];
  if (c.roomsOn || (c.workspaceOn && c.ws.mode === "room")) tabs.push("schedule");
  if (c.roomsOn && can(S, "roomBookings")) tabs.push("bookings");
  if (c.workspaceOn && can(S, "workspaceVisits")) tabs.push("workspace");
  root.innerHTML = `<h1 class="h4 fw-bold mb-3">${t("rentals")}</h1>
    ${tabs.length ? `<ul class="nav nav-pills mb-3 gap-1">${tabs.map((x) => `<li class="nav-item"><button type="button" class="nav-link" data-tab="${x}">${t("rn_tab_" + x)}</button></li>`).join("")}</ul><div id="rnBox"></div>`
      : `<div class="card card-soft p-4 text-muted">${t("rn_disabled")}${S.role === "admin" ? ` <a href="#settings">${t("settings")}</a>` : ""}</div>`}`;
  if (!tabs.length) return;
  if (!tabs.includes(tab)) tab = tabs.includes("bookings") ? "bookings" : tabs[0];
  const box = root.querySelector("#rnBox");
  const go = async () => {
    root.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    box.innerHTML = `<div class="text-center text-muted py-5"><div class="spinner-border"></div></div>`;
    if (tab === "schedule") await scheduleTab(box);
    else if (tab === "bookings") await bookingsTab(box);
    else await workspaceTab(box);
  };
  root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; go(); }));
  await go();
}

async function scheduleTab(box) {
  const S = session();
  const c = await loadRental();
  const data = await loadBranches(true);
  const onFree = c.roomsOn && can(S, "roomBookings", "add") ? (roomId, date, start, end, again) => openBooking({ roomId, date, start, end: fromMin(Math.min(toMin(end), toMin(start) + 120)) }, again) : null;
  await renderSchedule(box, { ...data, onFree });
}

// ===== الحجوزات =====
async function bookingsTab(box) {
  const S = session();
  if (!bkFrom) { bkFrom = today(); bkTo = addDaysIso(bkFrom, 30); }
  const mine = myBranchIds();
  const list = (await fs.getDocs(fs.query(col("roomBookings"), fs.where("date", ">=", bkFrom), fs.where("date", "<=", bkTo))).then(rows).catch(() => []))
    .filter((b) => (!mine || mine.includes(b.branchId)) && (bkStatus === "all" || (bkStatus === "cancelled" ? b.status === "cancelled" : b.status !== "cancelled")))
    .sort((a, b) => a.date.localeCompare(b.date) || toMin(a.start) - toMin(b.start));
  const sum = round2(list.filter((b) => b.status !== "cancelled").reduce((a, b) => a + (b.amount || 0), 0));
  const due = round2(list.filter((b) => b.status !== "cancelled").reduce((a, b) => a + Math.max(0, rest(b)), 0));
  box.innerHTML = `<div class="card card-soft p-3 mb-3"><div class="row g-2 align-items-end">
      <div class="col-6 col-md-auto"><label class="form-label small mb-1" for="bkFrom">${t("from")}</label><input id="bkFrom" type="date" class="form-control form-control-sm" value="${bkFrom}"></div>
      <div class="col-6 col-md-auto"><label class="form-label small mb-1" for="bkTo">${t("to")}</label><input id="bkTo" type="date" class="form-control form-control-sm" value="${bkTo}"></div>
      <div class="col-6 col-md-auto"><label class="form-label small mb-1" for="bkSt">${t("status")}</label><select id="bkSt" class="form-select form-select-sm">${["active", "cancelled", "all"].map((x) => `<option value="${x}" ${x === bkStatus ? "selected" : ""}>${t("rn_f_" + x)}</option>`).join("")}</select></div>
      ${can(S, "roomBookings", "add") ? `<div class="col-6 col-md-auto ms-md-auto"><button type="button" class="btn btn-brand btn-sm w-100" id="bkAdd"><i class="bi bi-plus-lg"></i> ${t("rn_new_booking")}</button></div>` : ""}
    </div>
    <div class="d-flex flex-wrap gap-3 small mt-3"><span>${t("rn_count")}: <b>${list.length}</b></span><span>${t("total")}: <b>${fmtMoney(sum)}</b></span><span>${t("rn_remaining")}: <b class="${due ? "text-danger" : ""}">${fmtMoney(due)}</b></span></div></div>
    <div class="card card-soft"><div class="table-responsive"><table class="table table-hover align-middle mb-0">
      <thead><tr><th>${t("code")}</th><th>${t("date")}</th><th>${t("rn_time")}</th><th>${t("room")}</th><th>${t("rn_client")}</th><th class="hide-sm">${t("rn_purpose")}</th><th>${t("amount")}</th><th>${t("status")}</th></tr></thead>
      <tbody>${list.length ? list.map((b) => `<tr class="row-link" data-id="${b.id}">
        <td class="cell-head"><span class="badge text-bg-light font-monospace">${esc(b.code)}</span>${b.seriesCount > 1 ? ` <span class="small text-muted">${b.seriesIndex}/${b.seriesCount}</span>` : ""}</td>
        <td>${esc(b.date)}</td><td class="text-nowrap">${t12(b.start)} – ${t12(b.end)}</td><td>${esc(b.roomName || "")}</td>
        <td>${esc(b.clientName || "")}</td><td class="hide-sm">${esc(b.purpose || "")}</td>
        <td class="text-nowrap">${fmtMoney(b.amount)}${b.status !== "cancelled" && rest(b) > 0 ? `<div class="small text-danger">${t("rn_remaining")} ${fmtMoney(rest(b))}</div>` : ""}</td><td>${bkBadge(b)}</td></tr>`).join("")
        : `<tr><td colspan="8" class="text-center text-muted py-4">${t("no_data")}</td></tr>`}</tbody></table></div></div>`;
  const again = () => bookingsTab(box);
  box.querySelector("#bkFrom").addEventListener("change", (e) => { bkFrom = e.target.value || today(); again(); });
  box.querySelector("#bkTo").addEventListener("change", (e) => { bkTo = e.target.value || bkFrom; again(); });
  box.querySelector("#bkSt").addEventListener("change", (e) => { bkStatus = e.target.value; again(); });
  box.querySelector("#bkAdd")?.addEventListener("click", () => openBooking({}, again));
  box.querySelectorAll("tr.row-link").forEach((tr) => tr.addEventListener("click", () => { location.hash = `#booking/${tr.dataset.id}`; }));
}

// فورم حجز جديد (أو تعديل حجز: existing)
export async function openBooking(pre = {}, done) {
  const S = session();
  const c = await loadRental();
  const { branches, rooms } = await loadBranches();
  const mine = myBranchIds();
  const wsRoom = c.workspaceOn && c.ws.mode === "room" ? c.ws.roomId : "";
  const rs = rooms.filter((r) => (!mine || mine.includes(r.branchId)) && r.id !== wsRoom);
  if (!rs.length) { toast(t("no_rooms"), "danger"); return; }
  const ex = pre.existing || null;
  const canDisc = hasSpecial(S, "discount");
  const trs = ex ? [] : await myTreasuries("deposit").catch(() => []);
  const bName = (id) => (branches.find((b) => b.id === id) || {}).name || "";
  const v = (k, d = "") => esc(ex ? ex[k] ?? d : pre[k] ?? d);
  const html = `<div class="row g-3">
    ${ex ? `<div class="col-12"><b>${esc(ex.clientCode || "")} · ${esc(ex.clientName || "")}</b></div>` : await clientPickerHtml(pre)}
    <div class="col-md-6"><label class="form-label" for="bkRoom">${t("room")} <span class="text-danger">*</span></label><select id="bkRoom" name="roomId" class="form-select" required>${rs.map((r) => `<option value="${r.id}" data-price="${Number(r.hourPrice) || 0}" ${r.id === (ex ? ex.roomId : pre.roomId) ? "selected" : ""}>${esc(r.name)}${branches.length > 1 ? " — " + esc(bName(r.branchId)) : ""}${r.hourPrice ? ` (${r.hourPrice} ${t("currency")}/${t("rn_hour")})` : ""}</option>`).join("")}</select></div>
    <div class="col-md-6"><label class="form-label" for="bkPurpose">${t("rn_purpose")}</label><input id="bkPurpose" name="purpose" class="form-control" value="${v("purpose")}" placeholder="${t("rn_purpose_ph")}"></div>
    <div class="col-md-4"><label class="form-label" for="bkDate">${t("date")} <span class="text-danger">*</span></label><input id="bkDate" name="date" type="date" class="form-control" required value="${v("date", today())}"></div>
    <div class="col-6 col-md-4"><label class="form-label" for="bkStart">${t("from")} <span class="text-danger">*</span></label><input id="bkStart" name="start" type="time" step="900" class="form-control" required value="${v("start")}"></div>
    <div class="col-6 col-md-4"><label class="form-label" for="bkEnd">${t("to")} <span class="text-danger">*</span></label><input id="bkEnd" name="end" type="time" step="900" class="form-control" required value="${v("end")}"></div>
    ${ex ? "" : `<div class="col-md-4"><label class="form-label" for="bkRep">${t("rn_repeat")}</label><select id="bkRep" name="repeat" class="form-select">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => `<option value="${n}">${n === 1 ? t("rn_no_repeat") : fill(t("rn_repeat_n"), { n })}</option>`).join("")}</select></div>`}
    <div class="col-md-4"><label class="form-label" for="bkDisc">${t("discount")}</label><input id="bkDisc" name="discount" type="number" min="0" step="any" class="form-control" value="${v("discount", 0)}" ${canDisc ? "" : "disabled"}>${canDisc ? "" : `<div class="form-text">${t("rn_disc_locked")}</div>`}</div>
    <div class="col-md-4"><div class="bk-calc" id="bkCalc"></div></div>
    ${ex ? "" : `<div class="col-12"><hr class="my-1"></div>
    <div class="col-md-6"><label class="form-label" for="bkPay">${c.depositRequired ? t("rn_deposit_req") : t("rn_pay_now")}${c.depositRequired ? ' <span class="text-danger">*</span>' : ""}</label><input id="bkPay" name="pay" type="number" min="0" step="any" class="form-control" value="0"><div class="form-text">${c.depositRequired ? t("rn_deposit_req_hint") : t("rn_deposit_opt_hint")}</div></div>
    <div class="col-md-6"><label class="form-label">${t("treasury")}</label>${trs.length ? treasurySelect(trs) : `<div class="form-text text-danger">${t("rn_no_treasury")}</div>`}</div>`}
    <div class="col-12"><label class="form-label" for="bkNotes">${t("notes")}</label><textarea id="bkNotes" name="notes" class="form-control" rows="2">${v("notes")}</textarea></div>
  </div>`;
  let resolveClient = null;
  openModal(ex ? `${t("edit")} — ${ex.code}` : t("rn_new_booking"), html, async (form) => {
    const room = rs.find((r) => r.id === form.roomId.value);
    const date = form.date.value, start = form.start.value, end = form.end.value;
    const hours = hoursBetween(start, end);
    if (!room || !date || !hours) throw new UserError("rn_err_time");
    const price = ex && ex.roomId === room.id ? ex.hourPrice : Number(room.hourPrice) || 0;
    if (!price) throw new UserError("rn_err_price");
    const n = ex ? 1 : Number(form.repeat.value) || 1;
    const gross = round2(hours * price);
    const discount = canDisc ? round2(Math.min(Number(form.discount.value) || 0, gross)) : (ex ? ex.discount || 0 : 0);
    const amount = round2(gross - discount);
    if (ex && amount < (ex.paid || 0)) throw new UserError("rn_err_below_paid");
    const dates = [...Array(n)].map((_, i) => addDaysIso(date, 7 * i));
    // تعارضات + خارج مواعيد العمل: أول ضغطة بتنبّه، التانية بتحفظ
    const b = branches.find((x) => x.id === room.branchId);
    const hrs = hoursOf(b, c);
    const warn = [];
    if (toMin(start) < toMin(hrs.open) || toMin(end) > toMin(hrs.close)) warn.push(`${t("rn_out_of_hours")} (${t12(hrs.open)} – ${t12(hrs.close)})`);
    for (const d of dates) {
      const cs = await roomBusyAt(room.id, d, start, end, { exceptBookingIds: ex ? [ex.id] : [] });
      cs.forEach((x) => warn.push(`${d}: ${x.label} ${t12(x.start)} – ${t12(x.end)}`));
    }
    const sig = [room.id, dates.join(","), start, end].join("|");
    if (warn.length && form.dataset.okSig !== sig) {
      form.dataset.okSig = sig;
      const e = new UserError("rn_conflict_title"); e.userMessage = `${t("rn_conflict_title")} ${warn.slice(0, 8).join(" · ")}${warn.length > 8 ? " …" : ""} — ${t("rn_conflict_again")}`; throw e;
    }
    const base = { roomId: room.id, roomName: room.name, branchId: room.branchId || "", start, end, hours, hourPrice: price, gross, discount, amount, purpose: form.purpose.value.trim(), notes: form.notes.value.trim() };
    if (ex) {
      const data = { ...base, date };
      await fs.updateDoc(ref("roomBookings", ex.id), { ...data, updatedAt: fs.serverTimestamp() });
      await audit("update", "roomBookings", ex.id, `${ex.code} ${ex.clientName}`, { date: ex.date, start: ex.start, end: ex.end, roomName: ex.roomName, amount: ex.amount }, { date, start, end, roomName: room.name, amount });
      toast(t("saved")); done && done(); return;
    }
    let pay = round2(Number(form.pay.value) || 0);
    if (c.depositRequired && !(pay > 0)) throw new UserError("rn_err_deposit");
    if (pay > amount * n) throw new UserError("rn_err_pay_over");
    const tr = pay > 0 ? trs.find((x) => x.id === form.treasuryId?.value) : null;
    if (pay > 0 && !tr) throw new UserError("rn_no_treasury");
    const client = await resolveClient();
    const seriesId = n > 1 ? fs.doc(col("roomBookings")).id : "";
    const docs = [];
    for (let i = 0; i < n; i++) docs.push({ ref: fs.doc(col("roomBookings")), code: await nextEntityCode("roomBookings") });
    // العربون/المدفوع بيتوزع على الحجوزات بالترتيب
    let left = pay;
    const items = docs.map((d, i) => {
      const paid = round2(Math.min(left, amount)); left = round2(left - paid);
      return { ...d, data: { ...base, ...client, date: dates[i], code: d.code, seriesId, seriesIndex: i + 1, seriesCount: n, paid, refunded: 0, payments: [], status: "confirmed",
        createdBy: S.profile.name || "", createdByUid: S.user.uid, deleted: false, createdAt: fs.serverTimestamp() } };
    });
    if (pay > 0) {
      await recordTx({ type: "rental", amount: pay, treasuryId: tr.id, treasuryName: tr.name, deltas: { [tr.id]: pay }, date: today(),
        bookingId: items[0].ref.id, bookingCode: items[0].code, clientName: client.clientName, reason: `${t("tx_rental")} ${items[0].code}${n > 1 ? ` (+${n - 1})` : ""} — ${client.clientName}` }, {
        write: (tx, txId) => items.forEach((it) => tx.set(it.ref, { ...it.data, payments: it.data.paid > 0 ? [{ txId, amount: it.data.paid, date: today(), treasuryName: tr.name, by: S.profile.name || "" }] : [] }))
      });
    } else {
      const batch = fs.writeBatch(db);
      items.forEach((it) => batch.set(it.ref, it.data));
      await batch.commit();
    }
    await audit("create", "roomBookings", items[0].ref.id, `${items[0].code} ${client.clientName} — ${room.name}${n > 1 ? ` ×${n}` : ""}`, null, { date, start, end, amount, repeat: n, paid: pay });
    toast(t("saved")); done && done();
  }, { size: "lg" });
  const form = freshForm();
  if (!ex) resolveClient = bindClientPicker(form);
  const calc = () => {
    const opt = form.roomId.selectedOptions[0];
    const price = ex && ex.roomId === form.roomId.value ? ex.hourPrice : Number(opt && opt.dataset.price) || 0;
    const h = hoursBetween(form.start.value, form.end.value);
    const gross = round2(h * price), disc = Math.min(Number(form.discount.value) || 0, gross), n = ex ? 1 : Number(form.repeat.value) || 1;
    const one = round2(gross - disc);
    form.querySelector("#bkCalc").innerHTML = !price ? `<span class="text-danger small">${t("rn_err_price")}</span>`
      : `<div class="small text-muted">${h || 0} ${t("rn_hour")} × ${price}</div><div class="fw-bold">${fmtMoney(one)}</div>${n > 1 ? `<div class="small">${t("total")} ×${n}: <b>${fmtMoney(round2(one * n))}</b></div>` : ""}`;
  };
  ["roomId", "start", "end", "discount", "repeat"].forEach((k) => form[k] && form[k].addEventListener("input", calc));
  form.roomId.addEventListener("change", calc);
  calc();
}

// ===== تفاصيل الحجز =====
export async function renderDetail(root, id) {
  const S = session();
  const b = await getOne("roomBookings", id).catch(() => null);
  if (!b || b.deleted) { root.innerHTML = `<div class="alert alert-warning">${t("not_found")}</div>`; return; }
  const reload = () => renderDetail(root, id);
  const live = b.status !== "cancelled";
  const pays = b.payments || [];
  root.innerHTML = `<a href="#rentals" class="small text-decoration-none"><i class="bi bi-arrow-right"></i> ${t("rentals")}</a>
    <div class="d-flex flex-wrap align-items-center gap-2 my-3">
      <h1 class="h4 fw-bold mb-0">${t("rn_booking")} <span class="badge text-bg-light font-monospace">${esc(b.code)}</span></h1>${bkBadge(b)}
      <div class="ms-auto d-flex flex-wrap gap-2">
        ${live && rest(b) > 0 && can(S, "roomBookings", "edit") ? `<button class="btn btn-sm btn-brand" id="bkPayBtn"><i class="bi bi-cash"></i> ${t("rn_collect")}</button>` : ""}
        ${live && can(S, "roomBookings", "edit") ? `<button class="btn btn-sm btn-outline-secondary" id="bkEditBtn"><i class="bi bi-pencil-square"></i> ${t("edit")}</button>
          <button class="btn btn-sm btn-outline-danger" id="bkCancelBtn"><i class="bi bi-x-circle"></i> ${t("rn_cancel_booking")}</button>` : ""}
      </div></div>
    <div class="row g-3">
      <div class="col-lg-7"><div class="card card-soft p-4 h-100">${infoGrid([
        ["rn_client", `${esc(b.clientCode || "")} · ${esc(b.clientName || "")}`],
        ["phone", b.phone ? `<bdi dir="ltr">${esc(b.phone)}</bdi>` : ""],
        ["rn_purpose", esc(b.purpose || "")],
        ["room", esc(b.roomName || "")],
        ["date", esc(b.date)],
        ["rn_time", `${t12(b.start)} – ${t12(b.end)} (${b.hours} ${t("rn_hour")})`],
        b.seriesCount > 1 ? ["rn_series", `${b.seriesIndex} / ${b.seriesCount}`] : null,
        ["notes", esc(b.notes || "")],
        ["rn_created_by", esc(b.createdBy || "")],
        !live ? ["rn_cancel_reason", esc(b.cancelReason || "")] : null
      ])}</div></div>
      <div class="col-lg-5"><div class="card card-soft p-4 h-100">${infoGrid([
        ["rn_hour_price", fmtMoney(b.hourPrice)], ["rn_gross", fmtMoney(b.gross)], b.discount ? ["discount", fmtMoney(b.discount)] : null,
        ["total", `<b>${fmtMoney(b.amount)}</b>`], ["rn_paid", fmtMoney(b.paid || 0)], b.refunded ? ["rn_refunded", fmtMoney(b.refunded)] : null,
        live ? ["rn_remaining", `<b class="${rest(b) > 0 ? "text-danger" : "text-success"}">${fmtMoney(Math.max(0, rest(b)))}</b>`] : null
      ])}
      ${pays.length ? `<h2 class="h6 fw-bold mt-4">${t("rn_payments")}</h2><ul class="list-unstyled small mb-0">${pays.map((p) => `<li class="d-flex justify-content-between border-bottom py-1"><span>${esc(p.date)} · ${esc(p.treasuryName || "")} · ${esc(p.by || "")}${p.reversal ? ` · <span class="badge text-bg-danger">${t("reversed")}</span>` : p.amount < 0 ? ` · <span class="badge text-bg-warning">${t("tx_rentalRefund")}</span>` : ""}</span><b class="${p.amount < 0 ? "text-danger" : ""}">${fmtMoney(p.amount)}</b></li>`).join("")}</ul>` : ""}
      </div></div></div>`;
  root.querySelector("#bkPayBtn")?.addEventListener("click", () => collectBooking(b, reload));
  root.querySelector("#bkEditBtn")?.addEventListener("click", () => openBooking({ existing: b }, reload));
  root.querySelector("#bkCancelBtn")?.addEventListener("click", () => cancelBooking(b, reload));
}

async function collectBooking(b, done) {
  const S = session();
  const trs = await myTreasuries("deposit").catch(() => []);
  if (!trs.length) { toast(t("rn_no_treasury"), "danger"); return; }
  openModal(`${t("rn_collect")} — ${b.code}`, `<div class="row g-3">
    <div class="col-md-6"><label class="form-label" for="cpAmt">${t("amount")}</label><input id="cpAmt" name="amount" type="number" min="0" step="any" class="form-control" value="${rest(b)}" required></div>
    <div class="col-md-6"><label class="form-label">${t("treasury")}</label>${treasurySelect(trs)}</div></div>`, async (form) => {
    const amount = round2(Number(form.amount.value) || 0);
    if (!(amount > 0) || amount > rest(b)) throw new UserError("rn_err_pay_over");
    const tr = trs.find((x) => x.id === form.treasuryId.value);
    const r = ref("roomBookings", b.id);
    await recordTx({ type: "rental", amount, treasuryId: tr.id, treasuryName: tr.name, deltas: { [tr.id]: amount }, date: today(), bookingId: b.id, bookingCode: b.code, clientName: b.clientName,
      reason: `${t("tx_rental")} ${b.code} — ${b.clientName}` }, {
      write: (tx, txId) => tx.update(r, { paid: fs.increment(amount), payments: fs.arrayUnion({ txId, amount, date: today(), treasuryName: tr.name, by: S.profile.name || "" }), updatedAt: fs.serverTimestamp() })
    });
    toast(t("saved")); done();
  }, { size: "md" });
}

async function cancelBooking(b, done) {
  const S = session();
  const canRefund = hasSpecial(S, "refund") && (b.paid || 0) > 0;
  const trs = canRefund ? await myTreasuries("withdraw").catch(() => []) : [];
  const later = b.seriesId ? (await fs.getDocs(fs.query(col("roomBookings"), fs.where("seriesId", "==", b.seriesId))).then(rows).catch(() => []))
    .filter((x) => x.id !== b.id && x.status !== "cancelled" && x.date > b.date && !(x.paid > 0)) : [];
  openModal(`${t("rn_cancel_booking")} — ${b.code}`, `<div class="row g-3">
    <div class="col-12"><label class="form-label" for="cnReason">${t("reason")} <span class="text-danger">*</span></label><input id="cnReason" name="reason" class="form-control" required></div>
    ${(b.paid || 0) > 0 ? `<div class="col-12"><div class="alert alert-light mb-0 small">${fill(t("rn_cancel_paid_note"), { paid: fmtMoney(b.paid) })}</div></div>
      ${canRefund && trs.length ? `<div class="col-md-6"><label class="form-label" for="cnRef">${t("refund_amount")}</label><input id="cnRef" name="refund" type="number" min="0" max="${b.paid}" step="any" class="form-control" value="0"><div class="form-text">${t("rn_refund_hint")}</div></div>
        <div class="col-md-6"><label class="form-label">${t("treasury")}</label>${treasurySelect(trs)}</div>` : `<div class="col-12 small text-muted">${t("rn_no_refund_perm")}</div>`}` : ""}
    ${later.length ? `<div class="col-12"><div class="form-check"><input class="form-check-input" type="checkbox" id="cnSeries" name="series"><label class="form-check-label" for="cnSeries">${fill(t("rn_cancel_series"), { n: later.length })}</label></div></div>` : ""}
  </div>`, async (form) => {
    const reason = form.reason.value.trim();
    if (!reason) throw new UserError("required");
    const refund = form.refund ? round2(Number(form.refund.value) || 0) : 0;
    if (refund < 0 || refund > (b.paid || 0)) throw new UserError("rn_err_refund");
    const upd = { status: "cancelled", cancelReason: reason, cancelledAt: fs.serverTimestamp(), cancelledBy: S.profile.name || "", updatedAt: fs.serverTimestamp() };
    const r = ref("roomBookings", b.id);
    if (refund > 0) {
      const tr = trs.find((x) => x.id === form.treasuryId.value);
      await recordTx({ type: "rentalRefund", amount: refund, treasuryId: tr.id, treasuryName: tr.name, deltas: { [tr.id]: -refund }, date: today(), bookingId: b.id, bookingCode: b.code, clientName: b.clientName,
        reason: `${t("tx_rentalRefund")} ${b.code} — ${reason}` }, {
        write: (tx, txId) => tx.update(r, { ...upd, refunded: refund, payments: fs.arrayUnion({ txId, amount: -refund, date: today(), treasuryName: tr.name, by: S.profile.name || "" }) })
      });
    } else await fs.updateDoc(r, upd);
    if (form.series && form.series.checked) {
      const batch = fs.writeBatch(db);
      later.forEach((x) => batch.update(ref("roomBookings", x.id), upd));
      await batch.commit();
    }
    await audit("update", "roomBookings", b.id, `${b.code} ${b.clientName} — ${t("rn_cancel_booking")}`, { status: b.status }, { status: "cancelled", reason, refund, series: form.series && form.series.checked ? later.length : 0 });
    toast(t("saved")); done();
  }, { size: "md", danger: true, submitLabel: t("rn_cancel_booking") });
}

// ===== الـ Workspace =====
const hm = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
const elapsedH = (v, end = Date.now()) => Math.max(0, round2(((end - (v.checkInMs || end)) / 3600000)));
async function workspaceTab(box) {
  const S = session();
  const c = await loadRental();
  const { rooms } = await loadBranches();
  const since = addDaysIso(today(), -6);
  const all = await fs.getDocs(fs.query(col("workspaceVisits"), fs.where("date", ">=", since))).then(rows).catch(() => []);
  const open = (await fs.getDocs(fs.query(col("workspaceVisits"), fs.where("status", "==", "in"))).then(rows).catch(() => [])).sort((a, b) => a.checkInMs - b.checkInMs);
  const done = all.filter((v) => v.status === "out").sort((a, b) => (b.checkOutMs || 0) - (a.checkOutMs || 0));
  const roomN = c.ws.mode === "room" ? ((rooms.find((r) => r.id === c.ws.roomId) || {}).name || "-") : t("rn_ws_floating_short");
  const full = c.ws.seats && open.length >= c.ws.seats;
  const todayIncome = round2(all.filter((v) => v.status === "out" && v.date === today()).reduce((a, v) => a + (v.paid || 0), 0));
  box.innerHTML = `<div class="stat-row mb-3">
      <div class="stat-tile"><span class="st-label">${t("rn_ws_now")}</span><span class="st-value ${full ? "text-danger" : ""}">${open.length}${c.ws.seats ? ` / ${c.ws.seats}` : ""}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rn_ws_today_income")}</span><span class="st-value text-success">${fmtMoney(todayIncome)}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rn_ws_prices")}</span><span class="st-value fs-6">${c.ws.hourPrice} / ${t("rn_hour")} · ${c.ws.dayPrice} / ${t("rn_day")}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rn_ws_place")}</span><span class="st-value fs-6">${esc(roomN)}</span></div></div>
    <div class="card card-soft p-3 mb-3"><div class="d-flex align-items-center gap-2 mb-2"><h2 class="h6 fw-bold mb-0">${t("rn_ws_inside")}</h2>
      ${can(S, "workspaceVisits", "add") ? `<button type="button" class="btn btn-brand btn-sm ms-auto" id="wsIn"><i class="bi bi-box-arrow-in-left"></i> ${t("rn_checkin")}</button>` : ""}</div>
      ${open.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><thead><tr><th>${t("rn_client")}</th><th>${t("rn_checkin_at")}</th><th>${t("rn_elapsed")}</th><th>${t("rn_so_far")}</th><th></th></tr></thead><tbody>
        ${open.map((v) => { const h = elapsedH(v); const a = wsAmount(h, c.ws); return `<tr><td class="cell-head">${esc(v.clientName)}<div class="small text-muted">${esc(v.clientCode || "")}</div></td><td>${esc(v.date)} ${t12(v.checkIn)}</td><td class="text-nowrap">${hm(h)}</td><td>${fmtMoney(a.amount)}${a.dayCap ? ` <span class="badge text-bg-light">${t("rn_day_cap")}</span>` : ""}</td>
          <td class="text-end">${can(S, "workspaceVisits", "edit") ? `<button class="btn btn-sm btn-outline-primary" data-out="${v.id}"><i class="bi bi-box-arrow-right"></i> ${t("rn_checkout")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`
        : `<p class="text-muted small mb-0">${t("rn_ws_empty")}</p>`}</div>
    <div class="card card-soft p-3"><h2 class="h6 fw-bold mb-2">${t("rn_ws_recent")}</h2>
      ${done.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><thead><tr><th>${t("rn_client")}</th><th>${t("date")}</th><th>${t("rn_time")}</th><th>${t("amount")}</th><th>${t("rn_paid")}</th><th></th></tr></thead><tbody>
        ${done.slice(0, 60).map((v) => `<tr><td class="cell-head">${esc(v.clientName)}</td><td>${esc(v.date)}</td><td class="text-nowrap">${t12(v.checkIn)} – ${t12(v.checkOut)} (${hm(v.hours)})</td><td>${fmtMoney(v.amount)}</td>
          <td>${fmtMoney(v.paid || 0)}${rest(v) > 0 ? `<div class="small text-danger">${t("rn_remaining")} ${fmtMoney(rest(v))}</div>` : ""}</td>
          <td class="text-end">${rest(v) > 0 && can(S, "workspaceVisits", "edit") ? `<button class="btn btn-sm btn-outline-success" data-pay="${v.id}">${t("rn_collect")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="text-muted small mb-0">${t("no_data")}</p>`}</div>`;
  const again = () => workspaceTab(box);
  box.querySelector("#wsIn")?.addEventListener("click", () => checkIn(open.length, again));
  box.querySelectorAll("[data-out]").forEach((x) => x.addEventListener("click", () => checkOut(open.find((v) => v.id === x.dataset.out), again)));
  box.querySelectorAll("[data-pay]").forEach((x) => x.addEventListener("click", () => wsPay(done.find((v) => v.id === x.dataset.pay), null, again)));
}

async function checkIn(inside, done) {
  const S = session();
  const c = await loadRental();
  openModal(t("rn_checkin"), `<div class="row g-3">${await clientPickerHtml()}
    <div class="col-md-6"><label class="form-label" for="wsTime">${t("rn_checkin_at")}</label><input id="wsTime" name="time" type="time" class="form-control" value="${nowHm()}" required></div>
    <div class="col-md-6"><label class="form-label" for="wsNote">${t("notes")}</label><input id="wsNote" name="notes" class="form-control"></div></div>`, async (form) => {
    if (c.ws.seats && inside >= c.ws.seats && form.dataset.fullOk !== "1") { form.dataset.fullOk = "1"; const e = new UserError("rn_ws_full"); e.userMessage = fill(t("rn_ws_full"), { n: c.ws.seats }); throw e; }
    const client = await resolve();
    const time = form.time.value || nowHm();
    const [h, m] = time.split(":").map(Number);
    const at = new Date(); at.setHours(h, m, 0, 0);
    if (at.getTime() > Date.now() + 60000) at.setDate(at.getDate() - 1);
    const code = await nextEntityCode("workspaceVisits");
    const r = fs.doc(col("workspaceVisits"));
    const data = { code, ...client, date: iso(at), checkIn: time, checkInMs: at.getTime(), status: "in", hourPrice: Number(c.ws.hourPrice) || 0, dayPrice: Number(c.ws.dayPrice) || 0,
      roomId: c.ws.mode === "room" ? c.ws.roomId : "", notes: form.notes.value.trim(), paid: 0, payments: [], createdBy: S.profile.name || "", createdByUid: S.user.uid, deleted: false };
    await fs.setDoc(r, { ...data, createdAt: fs.serverTimestamp() });
    await audit("create", "workspaceVisits", r.id, `${code} ${client.clientName} — ${t("rn_checkin")} ${time}`, null, { time });
    toast(t("saved")); done();
  }, { size: "md" });
  const form = freshForm();
  const resolve = bindClientPicker(form);
}

async function checkOut(v, done) {
  const S = session();
  const canDisc = hasSpecial(S, "discount");
  const trs = await myTreasuries("deposit").catch(() => []);
  const ws = { hourPrice: v.hourPrice, dayPrice: v.dayPrice };
  openModal(`${t("rn_checkout")} — ${v.clientName}`, `<div class="row g-3">
    <div class="col-md-6"><label class="form-label" for="woTime">${t("rn_checkout_at")}</label><input id="woTime" name="time" type="time" class="form-control" value="${nowHm()}" required></div>
    <div class="col-md-6"><label class="form-label" for="woDisc">${t("discount")}</label><input id="woDisc" name="discount" type="number" min="0" step="any" class="form-control" value="0" ${canDisc ? "" : "disabled"}></div>
    <div class="col-12"><div class="bk-calc" id="woCalc"></div></div>
    <div class="col-md-6"><label class="form-label" for="woPay">${t("rn_pay_now")}</label><input id="woPay" name="pay" type="number" min="0" step="any" class="form-control"></div>
    <div class="col-md-6"><label class="form-label">${t("treasury")}</label>${trs.length ? treasurySelect(trs) : `<div class="form-text text-danger">${t("rn_no_treasury")}</div>`}</div></div>`, async (form) => {
    const { hours, amount, endMs } = compute(form);
    const pay = round2(Number(form.pay.value) || 0);
    if (pay < 0 || pay > amount) throw new UserError("rn_err_pay_over");
    const tr = pay > 0 ? trs.find((x) => x.id === form.treasuryId?.value) : null;
    if (pay > 0 && !tr) throw new UserError("rn_no_treasury");
    const upd = { status: "out", checkOut: form.time.value, checkOutMs: endMs, hours, gross: compute(form).gross, discount: compute(form).discount, amount, updatedAt: fs.serverTimestamp() };
    await wsPay({ ...v, amount, paid: 0 }, { upd, pay, tr }, done);
    await audit("update", "workspaceVisits", v.id, `${v.code} ${v.clientName} — ${t("rn_checkout")} ${form.time.value}`, { status: "in" }, { status: "out", hours, amount, paid: pay });
  }, { size: "md" });
  const form = freshForm();
  const compute = (f) => {
    const [h, m] = (f.time.value || nowHm()).split(":").map(Number);
    const end = new Date(); end.setHours(h, m, 0, 0);
    if (end.getTime() < v.checkInMs) end.setDate(end.getDate() + 1);
    const hours = elapsedH(v, end.getTime());
    const a = wsAmount(hours, ws);
    const discount = canDisc ? round2(Math.min(Number(f.discount.value) || 0, a.amount)) : 0;
    return { hours, gross: a.amount, dayCap: a.dayCap, discount, amount: round2(a.amount - discount), endMs: end.getTime() };
  };
  const calc = () => {
    const x = compute(form);
    form.querySelector("#woCalc").innerHTML = `<div class="small text-muted">${t12(v.checkIn)} – ${t12(form.time.value)} · ${hm(x.hours)} × ${ws.hourPrice}${x.dayCap ? ` → ${t("rn_day_cap")} ${fmtMoney(ws.dayPrice)}` : ""}</div><div class="fw-bold fs-5">${fmtMoney(x.amount)}</div>`;
    if (!form.pay.dataset.touched) form.pay.value = x.amount;
  };
  form.pay.addEventListener("input", () => { form.pay.dataset.touched = "1"; });
  form.time.addEventListener("input", calc); form.discount.addEventListener("input", calc);
  calc();
}

// تحصيل زيارة: بعد الخروج، أو جوه الخروج نفسه (opts.upd)
async function wsPay(v, opts, done) {
  const S = session();
  const r = ref("workspaceVisits", v.id);
  const run = async (pay, tr, upd = {}) => {
    if (!(pay > 0)) { await fs.updateDoc(r, upd); return; }
    await recordTx({ type: "workspace", amount: pay, treasuryId: tr.id, treasuryName: tr.name, deltas: { [tr.id]: pay }, date: today(), visitId: v.id, visitCode: v.code, clientName: v.clientName,
      reason: `Workspace ${v.code} — ${v.clientName}` }, {
      write: (tx, txId) => tx.update(r, { ...upd, paid: fs.increment(pay), payments: fs.arrayUnion({ txId, amount: pay, date: today(), treasuryName: tr.name, by: S.profile.name || "" }) })
    });
  };
  if (opts) { await run(opts.pay, opts.tr, opts.upd); toast(t("saved")); done(); return; }
  const trs = await myTreasuries("deposit").catch(() => []);
  if (!trs.length) { toast(t("rn_no_treasury"), "danger"); return; }
  openModal(`${t("rn_collect")} — ${v.clientName}`, `<div class="row g-3">
    <div class="col-md-6"><label class="form-label" for="wpAmt">${t("amount")}</label><input id="wpAmt" name="amount" type="number" min="0" step="any" class="form-control" value="${rest(v)}"></div>
    <div class="col-md-6"><label class="form-label">${t("treasury")}</label>${treasurySelect(trs)}</div></div>`, async (form) => {
    const pay = round2(Number(form.amount.value) || 0);
    if (!(pay > 0) || pay > rest(v)) throw new UserError("rn_err_pay_over");
    await run(pay, trs.find((x) => x.id === form.treasuryId.value), { updatedAt: fs.serverTimestamp() });
    toast(t("saved")); done();
  }, { size: "md" });
}
