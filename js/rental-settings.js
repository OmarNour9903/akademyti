// إعدادات الأكاديمية: مواعيد العمل + تفعيل تأجير القاعات والـ Workspace + العربون
import { fs } from "./firebase.js?v=20261226171117";
import { t } from "./i18n.js?v=20261226171117";
import { esc, toast } from "./util.js?v=20261226171117";
import { ref, audit } from "./data.js?v=20261226171117";
import { loadBranches, toMin } from "./branches.js?v=20261226171117";
import { loadRental, resetRental } from "./rental.js?v=20261226171117";

export async function rentalSettings(box) {
  const c = await loadRental(true);
  const { branches, rooms } = await loadBranches(true);
  const bName = (id) => (branches.find((b) => b.id === id) || {}).name || "";
  const sw = (id, on, label, hint = "") => `<div class="form-check form-switch mb-2"><input class="form-check-input" type="checkbox" role="switch" id="${id}" ${on ? "checked" : ""}>
    <label class="form-check-label" for="${id}">${t(label)}</label>${hint ? `<div class="form-text mt-0">${t(hint)}</div>` : ""}</div>`;
  box.innerHTML = `<h2 class="h6 fw-bold mb-1">${t("rn_settings")}</h2><p class="text-muted small">${t("rn_settings_hint")}</p>
    <div class="row g-4">
      <div class="col-lg-4"><h3 class="h6 fw-semibold mb-2">${t("working_hours")}</h3>
        <div class="row g-2"><div class="col-6"><label class="form-label small" for="rsOpen">${t("opens_at")}</label><input id="rsOpen" type="time" class="form-control" value="${esc(c.openTime)}"></div>
        <div class="col-6"><label class="form-label small" for="rsClose">${t("closes_at")}</label><input id="rsClose" type="time" class="form-control" value="${esc(c.closeTime)}"></div></div>
        <div class="form-text">${t("rn_hours_hint")}</div></div>
      <div class="col-lg-4"><h3 class="h6 fw-semibold mb-2">${t("rn_tab_bookings")}</h3>
        ${sw("rsRooms", c.roomsOn, "rn_enable_rooms")}
        ${sw("rsDeposit", c.depositRequired, "rn_deposit_required", "rn_deposit_required_hint")}
        <div class="form-text">${t("rn_room_price_hint")} <a href="#branches">${t("branches")}</a></div></div>
      <div class="col-lg-4"><h3 class="h6 fw-semibold mb-2">Workspace</h3>
        ${sw("rsWs", c.workspaceOn, "rn_enable_ws")}
        <div class="row g-2" id="rsWsBox">
          <div class="col-12"><label class="form-label small" for="rsMode">${t("rn_ws_place")}</label><select id="rsMode" class="form-select">
            <option value="floating" ${c.ws.mode !== "room" ? "selected" : ""}>${t("rn_ws_floating")}</option>
            ${rooms.map((r) => `<option value="room:${r.id}" ${c.ws.mode === "room" && c.ws.roomId === r.id ? "selected" : ""}>${esc(r.name)}${branches.length > 1 ? " — " + esc(bName(r.branchId)) : ""}</option>`).join("")}</select></div>
          <div class="col-4"><label class="form-label small" for="rsSeats">${t("rn_seats")}</label><input id="rsSeats" type="number" min="1" class="form-control" value="${esc(c.ws.seats)}"></div>
          <div class="col-4"><label class="form-label small" for="rsHour">${t("rn_hour_price")}</label><input id="rsHour" type="number" min="0" step="any" class="form-control" value="${esc(c.ws.hourPrice)}"></div>
          <div class="col-4"><label class="form-label small" for="rsDay">${t("rn_day_price")}</label><input id="rsDay" type="number" min="0" step="any" class="form-control" value="${esc(c.ws.dayPrice)}"></div>
          <div class="col-12 form-text mt-0">${t("rn_ws_price_hint")}</div>
        </div></div>
    </div>
    <div class="text-end mt-3"><button type="button" class="btn btn-brand" id="rsSave">${t("save")}</button></div>`;
  const $ = (id) => box.querySelector("#" + id);
  const syncWs = () => $("rsWsBox").classList.toggle("opacity-50", !$("rsWs").checked);
  $("rsWs").addEventListener("change", syncWs); syncWs();
  $("rsSave").addEventListener("click", async () => {
    const open = $("rsOpen").value || "09:00", close = $("rsClose").value || "22:00";
    if (toMin(close) <= toMin(open)) { toast(t("err_hours_range"), "danger"); return; }
    const mode = $("rsMode").value;
    const data = {
      openTime: open, closeTime: close, roomsOn: $("rsRooms").checked, workspaceOn: $("rsWs").checked, depositRequired: $("rsDeposit").checked,
      ws: { mode: mode.startsWith("room:") ? "room" : "floating", roomId: mode.startsWith("room:") ? mode.slice(5) : "",
        seats: Math.max(1, Number($("rsSeats").value) || 1), hourPrice: Math.max(0, Number($("rsHour").value) || 0), dayPrice: Math.max(0, Number($("rsDay").value) || 0) }
    };
    if (data.workspaceOn && !data.ws.hourPrice) { toast(t("rn_err_ws_price"), "danger"); return; }
    const btn = $("rsSave"); btn.disabled = true;
    try {
      await fs.setDoc(ref("settings", "rental"), { ...data, updatedAt: fs.serverTimestamp() });
      await audit("update", "settings", "rental", t("rn_settings"), { roomsOn: c.roomsOn, workspaceOn: c.workspaceOn, depositRequired: c.depositRequired, openTime: c.openTime, closeTime: c.closeTime }, { roomsOn: data.roomsOn, workspaceOn: data.workspaceOn, depositRequired: data.depositRequired, openTime: open, closeTime: close });
      resetRental();
      toast(t("rn_saved_reload"));
      setTimeout(() => location.reload(), 900);
    } catch (e) { console.error(e); toast(t("err_generic"), "danger"); btn.disabled = false; }
  });
}
