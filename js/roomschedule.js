// جدول القاعات: كل قاعة × أيام الأسبوع، وكل يوم بالترتيب الزمني (فاضي / محاضرة / حجز / Workspace)
import { t } from "./i18n.js?v=20261226170926";
import { esc } from "./util.js?v=20261226170926";
import { toMin, myBranchIds } from "./branches.js?v=20261226170926";
import { loadRental, hoursOf, busyBetween, dayTimeline } from "./rental.js?v=20261226170926";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const satOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 1) % 7)); };
export const t12 = (hm) => { const n = toMin(hm); if (n == null) return ""; const h = Math.floor(n / 60) % 24, m = n % 60; return `${((h + 11) % 12) + 1}${m ? ":" + pad(m) : ""} ${t(h < 12 ? "am" : "pm")}`; };

let weekStart = null, schedBranch = "", selDay = "";

// onFree(roomId, date, start, end): لو موجود، الفترة الفاضية بتبقى زرار (حجز سريع)
export async function renderSchedule(box, { branches, rooms, onFree } = {}) {
  const c = await loadRental();
  const mine = myBranchIds();
  const list = branches.filter((b) => !mine || mine.includes(b.id));
  if (!list.length) { box.innerHTML = `<div class="card card-soft p-4 text-muted">${t("no_branches")}</div>`; return; }
  if (!list.find((b) => b.id === schedBranch)) schedBranch = list[0].id;
  if (!weekStart) weekStart = satOf(new Date());
  const b = list.find((x) => x.id === schedBranch);
  const hrs = hoursOf(b, c);
  const rs = rooms.filter((r) => r.branchId === b.id);
  const days = [...Array(7)].map((_, i) => addDays(weekStart, i));
  const busy = await busyBetween(iso(days[0]), iso(days[6]));
  const todayIso = iso(new Date());
  const fmtDay = (d) => d.toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "ar-EG-u-nu-latn", { weekday: "short", day: "numeric", month: "short" });
  const wsRoom = c.workspaceOn && c.ws.mode === "room" ? c.ws.roomId : "";
  if (!days.some((d) => iso(d) === selDay)) selDay = days.some((d) => iso(d) === todayIso) ? todayIso : iso(days[0]);
  const roomMeta = (r) => `${r.capacity ? `<div class="small text-muted fw-normal">${t("capacity")} ${r.capacity}</div>` : ""}${c.roomsOn && r.hourPrice ? `<div class="small text-muted fw-normal">${r.hourPrice} ${t("currency")} / ${t("hour")}</div>` : ""}`;
  const line = (r, day) => {
    const items = busy.filter((x) => x.roomId === r.id && x.date === day);
    if (wsRoom === r.id) items.push({ kind: "workspace", start: hrs.open, end: hrs.close });
    return `<div class="day-line">${dayTimeline(items, hrs.open, hrs.close).map((x) => seg(x, r, day)).join("")}</div>`;
  };
  const seg = (x, r, d) => {
    const time = `<b>${t12(x.startHm)} – ${t12(x.endHm)}</b>`;
    if (x.kind === "free") return onFree ? `<button type="button" class="slot-free" data-free="${r.id}|${d}|${x.startHm}|${x.endHm}" title="${t("book_this_slot")}">${t12(x.startHm)} – ${t12(x.endHm)}</button>`
      : `<span class="slot-free">${t12(x.startHm)} – ${t12(x.endHm)}</span>`;
    if (x.kind === "session") return `<a href="#group/${x.groupId}" class="slot-busy ${x.clash ? "is-clash" : ""}" title="${esc(x.sub)}">${time}<span>${esc(x.label)}</span></a>`;
    if (x.kind === "booking") return `<a href="#booking/${x.id}" class="slot-book ${x.clash ? "is-clash" : ""}" title="${esc(x.sub)}">${time}<span><i class="bi bi-key"></i> ${esc(x.label)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</a>`;
    return `<span class="slot-ws">${time}<span><i class="bi bi-laptop"></i> Workspace</span></span>`;
  };
  box.innerHTML = `<div class="card card-soft p-3 mb-3"><div class="d-flex flex-wrap gap-2 align-items-center">
      ${list.length > 1 ? `<select id="schedBranch" class="form-select form-select-sm w-auto" aria-label="${t("branch")}">${list.map((x) => `<option value="${x.id}" ${x.id === b.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` : `<b>${esc(b.name)}</b>`}
      <div class="month-nav ms-auto"><button type="button" class="btn btn-sm btn-light" id="wPrev" aria-label="${t("prev_week")}"><i class="bi bi-chevron-right"></i></button>
        <span class="fw-semibold small px-2">${fmtDay(days[0])} – ${fmtDay(days[6])}</span>
        <button type="button" class="btn btn-sm btn-light" id="wNext" aria-label="${t("next_week")}"><i class="bi bi-chevron-left"></i></button>
        <button type="button" class="btn btn-sm btn-outline-secondary text-nowrap" id="wThis">${t("this_week")}</button></div></div>
      <p class="small text-muted mb-0 mt-2">${t("working_hours")} ${t12(hrs.open)} – ${t12(hrs.close)}</p>
      <div class="slot-legend mt-2"><span class="slot-free">${t("free")}</span><span class="slot-busy">${t("session")}</span>${c.roomsOn ? `<span class="slot-book">${t("room_booking")}</span>` : ""}${wsRoom ? `<span class="slot-ws">Workspace</span>` : ""}</div></div>
    ${rs.length ? `<div class="table-responsive room-grid-wrap"><table class="table room-grid no-stack align-top mb-0">
      <thead><tr><th>${t("room")}</th>${days.map((d) => `<th class="${iso(d) === todayIso ? "is-today" : ""}">${fmtDay(d)}</th>`).join("")}</tr></thead>
      <tbody>${rs.map((r) => `<tr><th scope="row" class="room-name">${esc(r.name)}${roomMeta(r)}</th>${days.map((d) => `<td class="${iso(d) === todayIso ? "is-today" : ""}">${line(r, iso(d))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="day-view">
      <div class="day-chips" role="tablist">${days.map((d) => `<button type="button" role="tab" class="day-chip ${iso(d) === selDay ? "active" : ""} ${iso(d) === todayIso ? "is-today" : ""}" data-day="${iso(d)}" aria-selected="${iso(d) === selDay}">${fmtDay(d)}</button>`).join("")}</div>
      ${rs.map((r) => `<div class="card card-soft p-3 mb-2"><div class="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-2"><b>${esc(r.name)}</b><span class="small text-muted">${[r.capacity ? `${t("capacity")} ${r.capacity}` : "", c.roomsOn && r.hourPrice ? `${r.hourPrice} ${t("currency")} / ${t("hour")}` : ""].filter(Boolean).join(" · ")}</span></div>${line(r, selDay)}</div>`).join("")}
    </div>` : `<div class="card card-soft p-4 text-muted">${t("no_rooms")}</div>`}`;
  const again = () => renderSchedule(box, { branches, rooms, onFree });
  box.querySelector("#schedBranch")?.addEventListener("change", (e) => { schedBranch = e.target.value; again(); });
  box.querySelector("#wPrev").addEventListener("click", () => { weekStart = addDays(weekStart, -7); again(); });
  box.querySelector("#wNext").addEventListener("click", () => { weekStart = addDays(weekStart, 7); again(); });
  box.querySelector("#wThis").addEventListener("click", () => { weekStart = satOf(new Date()); again(); });
  box.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => { selDay = b.dataset.day; again(); }));
  if (onFree) box.querySelectorAll("[data-free]").forEach((x) => x.addEventListener("click", () => { const [r, d, s, e] = x.dataset.free.split("|"); onFree(r, d, s, e, again); }));
}
