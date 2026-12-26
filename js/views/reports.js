// التقارير المالية: الأكاديمية لفترة، الكورسات والمجموعات، كشف حساب طالب
import { fs } from "../firebase.js?v=20261226151738";
import { t, currentLang } from "../i18n.js?v=20261226151738";
import { esc } from "../util.js?v=20261226151738";
import { col, session } from "../data.js?v=20261226151738";
import { fmtMoney, statusBadge } from "../crud.js?v=20261226151738";
import { today, enrollmentTotals, instNos } from "../enroll.js?v=20261226151738";
import { myTreasuries, readBalance } from "../money.js?v=20261226151738";
import { loadBranches, branchesOn, inScope, activeBranchIds, branchName, enrollInScope } from "../branches.js?v=20261226151738";

const r2 = (n) => Math.round(n * 100) / 100;
const empty = (k = "no_data") => `<p class="text-muted small mb-0">${t(k)}</p>`;
const all = async (c) => (await fs.getDocs(col(c))).docs.map((d) => ({ id: d.id, ...d.data() }));
let tab = "academy";
// الفترة: شهر (بأسهم قبل وبعد، وآخر شهر هو الشهر الحالي) أو فترة مخصصة
const range = { month: today().slice(0, 7), from: today().slice(0, 7) + "-01", to: today() };
const isoOf2 = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
function setMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  range.month = ym;
  range.from = `${ym}-01`;
  const end = isoOf2(new Date(y, m, 0));
  range.to = end > today() ? today() : end;
}
const shiftMonth = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthName = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString(currentLang() === "ar" ? "ar-EG-u-nu-latn" : "en-US", { month: "long", year: "numeric" }); };
let data = null;

export async function render(root) {
  root.innerHTML = `<div class="d-flex flex-wrap align-items-center gap-2 mb-3"><h1 class="h4 fw-bold mb-0">${t("reports")}</h1>
      <span class="ms-auto d-flex gap-2"><button type="button" class="btn btn-sm btn-outline-success btn-wide" id="xlsRep"><i class="bi bi-file-earmark-excel"></i> ${t("export_excel")}</button>
      <button class="btn btn-sm btn-outline-secondary btn-wide" id="printRep"><i class="bi bi-printer"></i> ${t("print")}</button></span></div>
    <ul class="nav nav-pills report-tabs mb-3" role="tablist">
      ${["academy", "courses", "statement"].map((k) => `<li class="nav-item"><button class="nav-link ${tab === k ? "active" : ""}" data-tab="${k}" type="button">${t("rep_" + k)}</button></li>`).join("")}
    </ul>
    <div id="repBody"><div class="text-center text-muted py-5"><div class="spinner-border"></div></div></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(root); }));
  root.querySelector("#xlsRep").addEventListener("click", async () => {
    (await import("../excel.js?v=20261226151738")).exportTables(`${t("rep_" + tab)} ${tab === "academy" ? `${range.from} - ${range.to}` : today()}`, root.querySelector("#repBody"));
  });
  // الطباعة بتنسخ التقرير في منطقة الطباعة (نفس طريقة الإيصال)
  root.querySelector("#printRep").addEventListener("click", () => {
    const area = document.getElementById("printArea");
    area.innerHTML = `<div class="print-report"><h1 class="h5 fw-bold mb-1">${esc(session().tenant.name)} — ${t("rep_" + tab)}</h1>
      <p class="small text-muted mb-3">${tab === "academy" ? `${t("from_date")} <bdi>${range.from}</bdi> ${t("to_date")} <bdi>${range.to}</bdi> · ` : ""}${t("printed_at")} <bdi>${today()}</bdi></p>${root.querySelector("#repBody").innerHTML}</div>`;
    area.querySelectorAll("input, button, datalist, label[for=stuPick]").forEach((el) => el.remove());
    window.print();
  });
  // كل البيانات بتتحمل مرة واحدة والحسابات بتتعمل هنا
  if (!data) {
    const [payments, txs, enrolls, groups] = await Promise.all([all("payments"), all("transactions"), all("enrollments"), all("groups")]);
    data = { payments, txs, enrolls: enrolls.filter((e) => !e.deleted), groups: groups.filter((g) => !g.deleted) };
    setTimeout(() => { data = null; }, 60 * 1000);
  }
  // الفرع المختار فوق: التقارير بتتحسب على مجموعاته وخزنه بس
  await loadBranches();
  if (!data.full) data.full = { payments: data.payments, txs: data.txs, enrolls: data.enrolls, groups: data.groups };
  const ids = activeBranchIds();
  if (ids) {
    const tn = data.tnames || (data.tnames = (await fs.getDocs(col("treasuryNames")).catch(() => ({ docs: [] }))).docs.map((d) => ({ id: d.id, ...d.data() })));
    const gOk = new Set(data.full.groups.filter((g) => inScope(g, { onlineFree: true })).map((g) => g.id));
    const tOk = new Set(tn.filter((x) => inScope(x)).map((x) => x.id));
    // فلوس المجموعة الأونلاين بتتحسب على فرع الخزنة، عشان مجموع الفروع يطلع مظبوط
    const onl = new Set(data.full.groups.filter((g) => g.mode === "online" && !g.branchId).map((g) => g.id));
    data.payments = data.full.payments.filter((p) => (onl.has(p.groupId) ? tOk.has(p.treasuryId) : gOk.has(p.groupId)));
    const stu = data.stu || (data.stu = Object.fromEntries((await all("students").catch(() => [])).map((s) => [s.id, s])));
    const gById = Object.fromEntries(data.full.groups.map((g) => [g.id, g]));
    data.enrolls = data.full.enrolls.filter((e) => enrollInScope(e, gById[e.groupId], stu[e.studentId]));
    data.groups = data.full.groups.filter((g) => gOk.has(g.id));
    data.txs = data.full.txs.filter((x) => tOk.has(x.treasuryId));
  } else Object.assign(data, data.full);
  if (branchesOn()) root.querySelector("#repBody").insertAdjacentHTML("beforebegin", `<p class="small text-muted mb-2"><i class="bi bi-geo-alt"></i> ${ids ? ids.map(branchName).join("، ") : t("all_branches")}</p>`);
  const box = root.querySelector("#repBody");
  if (tab === "academy") await academy(box, root);
  else if (tab === "courses") courses(box);
  else statement(box);
}

// ===== الأكاديمية لفترة =====
async function academy(box, root) {
  const inR = (x) => (x.date || "") >= range.from && (x.date || "") <= range.to;
  const pays = data.payments.filter((p) => !p.reversedBy && inR(p));
  const tx = data.txs.filter((x) => !x.reversedBy && inR(x));
  const rentIn = r2(tx.filter((x) => x.type === "rental" || x.type === "workspace").reduce((a, x) => a + x.amount, 0));
  const income = r2(pays.reduce((a, p) => a + p.amount, 0) + rentIn);
  const refunds = r2(tx.filter((x) => x.type === "refund" || x.type === "rentalRefund").reduce((a, x) => a + x.amount, 0));
  const exps = tx.filter((x) => x.type === "expense");
  const expenses = r2(exps.reduce((a, x) => a + x.amount, 0));
  const net = r2(income - refunds - expenses);
  const byCat = {};
  exps.forEach((x) => { const k = x.categoryName || t("other"); byCat[k] = r2((byCat[k] || 0) + x.amount); });
  const byMethod = {};
  pays.forEach((p) => { const k = t("m_" + p.method); byMethod[k] = r2((byMethod[k] || 0) + p.amount); });
  tx.filter((x) => x.type === "rental" || x.type === "workspace").forEach((x) => { const k = t("tx_" + x.type); byMethod[k] = r2((byMethod[k] || 0) + x.amount); });
  let od = { n: 0, amt: 0 };
  data.enrolls.filter((e) => e.status === "active").forEach((e) => { const x = enrollmentTotals(e); od.n += x.overdueCount; od.amt += x.overdueAmount; });
  const trs = await myTreasuries("viewBalance").catch(() => []);
  const bals = await Promise.all(trs.map(async (x) => ({ name: x.name, bal: await readBalance(x.id).catch(() => null) })));
  const kv = (obj) => Object.keys(obj).length ? `<table class="table table-sm mb-0"><tbody>${Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="text-end fw-semibold">${fmtMoney(v)}</td></tr>`).join("")}</tbody></table>` : empty();
  box.innerHTML = `
    <div class="card card-soft p-3 mb-3">
      <div class="month-nav">
        <button type="button" class="btn btn-light btn-icon" id="mPrev" title="${t("prev_month")}" aria-label="${t("prev_month")}"><i class="bi bi-chevron-right"></i></button>
        <div class="month-label">${range.month ? esc(monthName(range.month)) : `<bdi>${range.from}</bdi> — <bdi>${range.to}</bdi>`}</div>
        <button type="button" class="btn btn-light btn-icon" id="mNext" title="${t("next_month")}" aria-label="${t("next_month")}" ${range.month && range.month >= today().slice(0, 7) ? "disabled" : ""}><i class="bi bi-chevron-left"></i></button>
      </div>
      <details class="custom-range" ${range.month ? "" : "open"}><summary class="small">${t("custom_range")}</summary>
        <div class="row g-2 align-items-end mt-1">
          <div class="col-6 col-md-3"><label class="form-label small" for="rFrom">${t("from_date")}</label><input id="rFrom" type="date" class="form-control form-control-sm" value="${range.from}" max="${today()}"></div>
          <div class="col-6 col-md-3"><label class="form-label small" for="rTo">${t("to_date")}</label><input id="rTo" type="date" class="form-control form-control-sm" value="${range.to}" max="${today()}"></div>
          <div class="col-12 col-md-6"><button type="button" class="btn btn-sm btn-outline-secondary" id="mThis">${t("back_to_this_month")}</button></div>
        </div>
      </details>
    </div>
    <div class="stat-row mb-3">
      <div class="stat-tile"><span class="st-label">${t("rep_income")}</span><span class="st-value text-success">${fmtMoney(income)}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rep_refunds")}</span><span class="st-value">${fmtMoney(refunds)}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rep_expenses")}</span><span class="st-value text-danger">${fmtMoney(expenses)}</span></div>
      <div class="stat-tile"><span class="st-label">${t("rep_net")}</span><span class="st-value ${net < 0 ? "text-danger" : "text-success"}">${fmtMoney(net)}</span></div>
      <div class="stat-tile"><span class="st-label">${t("overdue_card")}</span><span class="st-value text-danger">${od.n} <span class="fs-6">(${fmtMoney(od.amt)})</span></span></div>
    </div>
    <div class="row g-3">
      <div class="col-lg-4"><div class="card card-soft p-4 h-100"><h2 class="h6 fw-bold mb-3">${t("rep_expenses_by_cat")}</h2>${kv(byCat)}</div></div>
      <div class="col-lg-4"><div class="card card-soft p-4 h-100"><h2 class="h6 fw-bold mb-3">${t("rep_income_by_method")}</h2>${kv(byMethod)}</div></div>
      <div class="col-lg-4"><div class="card card-soft p-4 h-100"><h2 class="h6 fw-bold mb-3">${t("treasury_balances")}</h2>${bals.length ? kv(Object.fromEntries(bals.filter((b) => b.bal != null).map((b) => [b.name, b.bal]))) : empty("no_balance_access")}</div></div>
    </div>`;
  const apply = () => { range.month = null; range.from = box.querySelector("#rFrom").value || range.from; range.to = box.querySelector("#rTo").value || range.to; render(root); };
  box.querySelector("#rFrom").addEventListener("change", apply);
  box.querySelector("#rTo").addEventListener("change", apply);
  // السهم اللي ورا = الشهر اللي قبله، واللي قدام = الشهر اللي بعده (مقفول على الشهر الحالي)
  box.querySelector("#mPrev").addEventListener("click", () => { setMonth(shiftMonth(range.month || range.from.slice(0, 7), -1)); render(root); });
  box.querySelector("#mNext").addEventListener("click", () => {
    const next = shiftMonth(range.month || range.from.slice(0, 7), 1);
    if (next > today().slice(0, 7)) return;
    setMonth(next); render(root);
  });
  box.querySelector("#mThis").addEventListener("click", () => { setMonth(today().slice(0, 7)); render(root); });
}

// ===== الكورسات والمجموعات =====
function courses(box) {
  const exps = data.txs.filter((x) => x.type === "expense" && !x.reversedBy && x.groupId);
  const g = {};
  for (const e of data.enrolls) {
    const k = e.groupId;
    g[k] = g[k] || { required: 0, paid: 0, rem: 0, students: 0, expenses: 0 };
    const x = enrollmentTotals(e);
    g[k].required += x.total; g[k].paid += x.paid; g[k].rem += x.remaining;
    if (e.status === "active") g[k].students++;
  }
  exps.forEach((x) => { g[x.groupId] = g[x.groupId] || { required: 0, paid: 0, rem: 0, students: 0, expenses: 0 }; g[x.groupId].expenses += x.amount; });
  const byCourse = {};
  for (const grp of data.groups) {
    const c = byCourse[grp.courseId] = byCourse[grp.courseId] || { name: grp.courseName, code: grp.courseCode, groups: [], tot: { required: 0, paid: 0, rem: 0, students: 0, expenses: 0 } };
    const v = g[grp.id] || { required: 0, paid: 0, rem: 0, students: 0, expenses: 0 };
    c.groups.push({ grp, v });
    Object.keys(c.tot).forEach((k) => { c.tot[k] += v[k]; });
  }
  const line = (label, v, strong = false) => `<tr class="${strong ? "fw-semibold table-light" : ""}"><td>${label}</td><td>${v.students}</td><td>${fmtMoney(r2(v.required))}</td><td class="text-success">${fmtMoney(r2(v.paid))}</td>
    <td class="${v.rem > 0 ? "text-danger" : ""}">${fmtMoney(r2(v.rem))}</td><td>${fmtMoney(r2(v.expenses))}</td><td class="${v.paid - v.expenses < 0 ? "text-danger" : ""}">${fmtMoney(r2(v.paid - v.expenses))}</td></tr>`;
  const list = Object.values(byCourse);
  box.innerHTML = list.length ? list.map((c) => `<div class="card card-soft p-4 mb-3">
    <h2 class="h6 fw-bold mb-3"><bdi class="code-chip">${esc(c.code || "")}</bdi> ${esc(c.name)}</h2>
    <div class="table-responsive"><table class="table table-sm align-middle mb-0">
      <thead><tr><th>${t("group")}</th><th>${t("students")}</th><th>${t("rep_required")}</th><th>${t("collected")}</th><th>${t("left")}</th><th>${t("rep_expenses")}</th><th>${t("rep_net")}</th></tr></thead>
      <tbody>${c.groups.map(({ grp, v }) => line(`<a href="#group/${grp.id}" class="code-chip text-decoration-none">${esc(grp.code)}</a> ${statusBadge(grp.status)}`, v)).join("")}${c.groups.length > 1 ? line(t("course_total"), c.tot, true) : ""}</tbody>
    </table></div></div>`).join("") + `<p class="small text-muted">${t("rep_courses_note")}</p>` : empty();
}

// ===== كشف حساب طالب =====
let stuSel = "";
function statement(box) {
  const students = {};
  data.enrolls.forEach((e) => { students[e.studentId] = `${e.studentCode} — ${e.studentName}`; });
  const opts = Object.entries(students).sort((a, b) => a[1].localeCompare(b[1]));
  box.innerHTML = `<div class="card card-soft p-3 mb-3"><label class="form-label small" for="stuPick">${t("student")}</label>
      <input id="stuPick" class="form-control" list="stuList" placeholder="${t("statement_pick")}" value="${esc(students[stuSel] || "")}" autocomplete="off">
      <datalist id="stuList">${opts.map(([, n]) => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
    <div id="stmt"></div>`;
  const pick = box.querySelector("#stuPick");
  const draw = () => {
    const out = box.querySelector("#stmt");
    if (!stuSel) { out.innerHTML = empty("statement_pick"); return; }
    const ens = data.enrolls.filter((e) => e.studentId === stuSel);
    const ids = new Set(ens.map((e) => e.id));
    const lines = [];
    ens.forEach((e) => {
      // تاريخ الاشتراك = أقدم من تاريخ إنشائه وأول دفعة عليه
      const firstPay = data.payments.filter((p) => p.enrollmentId === e.id).map((p) => p.date).sort()[0] || "";
      const created = e.createdAt && e.createdAt.toDate ? isoOf(e.createdAt.toDate()) : "";
      const d = [created, firstPay].filter(Boolean).sort()[0] || "";
      lines.push({ ord: 0, date: d, desc: `${t("st_charge")} — ${e.courseName} (${e.groupCode})`, debit: e.originalPrice || 0 });
      if (e.discount) lines.push({ ord: 1, date: d, desc: `${t("discount")} — ${e.discountReason || ""}`, credit: e.discount });
      if (e.status === "cancelled") {
        const rest = r2((e.finalPrice || 0) - (e.paid || 0) + (e.refunded || 0));
        if (rest > 0) lines.push({ ord: 9, date: e.cancelledAt && e.cancelledAt.toDate ? isoOf(e.cancelledAt.toDate()) : "", desc: `${t("st_cancel")} — ${e.cancelReason || ""}`, credit: rest });
      }
    });
    data.payments.filter((p) => ids.has(p.enrollmentId)).forEach((p) => {
      lines.push({ ord: 2, date: p.date, desc: `${t("payment")} ${p.code} — ${t("installment")} ${instNos(p)}`, credit: p.amount });
      if (p.reversedBy) { const rv = data.txs.find((x) => x.id === p.reversedBy); lines.push({ ord: 3, date: rv ? rv.date : p.date, desc: `${t("reversed")} ${p.code}${rv ? ` — ${rv.reason}` : ""}`, debit: p.amount }); }
    });
    data.txs.filter((x) => x.type === "refund" && ids.has(x.enrollmentId)).forEach((x) => {
      lines.push({ ord: 4, date: x.date, desc: `${t("refunded")} ${x.code || ""} — ${x.reason || ""}`, debit: x.amount });
      if (x.reversedBy) lines.push({ ord: 5, date: x.date, desc: `${t("reversed")} ${x.code || ""}`, credit: x.amount });
    });
    lines.sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.ord || 0) - (b.ord || 0));
    let bal = 0;
    const tot = ens.reduce((a, e) => { const x = enrollmentTotals(e); a.total += x.total; a.paid += x.paid; a.rem += x.remaining; return a; }, { total: 0, paid: 0, rem: 0 });
    out.innerHTML = `<div class="card card-soft p-4"><h2 class="h6 fw-bold mb-3">${t("rep_statement")} — ${esc(students[stuSel])}</h2>
      <div class="table-responsive"><table class="table table-sm align-middle mb-3">
        <thead><tr><th>${t("date")}</th><th>${t("description")}</th><th>${t("debit")}</th><th>${t("credit")}</th><th>${t("balance_due")}</th></tr></thead>
        <tbody>${lines.map((l) => { bal = r2(bal + (l.debit || 0) - (l.credit || 0)); return `<tr><td dir="ltr" class="text-end text-nowrap">${esc(l.date || "-")}</td><td>${esc(l.desc)}</td>
          <td>${l.debit ? fmtMoney(l.debit) : ""}</td><td class="text-success">${l.credit ? fmtMoney(l.credit) : ""}</td><td class="fw-semibold ${bal > 0 ? "text-danger" : ""}">${fmtMoney(bal)}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="totals-bar grand"><span>${t("grand_required")}: <b>${fmtMoney(r2(tot.total))}</b></span><span>${t("grand_collected")}: <b class="text-success">${fmtMoney(r2(tot.paid))}</b></span><span>${t("grand_remaining")}: <b class="${tot.rem > 0 ? "text-danger" : ""}">${fmtMoney(r2(tot.rem))}</b></span></div>
      <p class="small text-muted mt-2 mb-0"><a href="#student/${esc(stuSel)}">${t("open_student_file")}</a></p></div>`;
  };
  pick.addEventListener("change", () => { const hit = opts.find(([, n]) => n === pick.value.trim()); stuSel = hit ? hit[0] : ""; draw(); });
  draw();
}
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
