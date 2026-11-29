// إعدادات ظهور البوابات: إعداد واحد لكل الطلاب وإعداد واحد لكل المحاضرين
// القيم الافتراضية لازم تطابق الافتراضي في firestore.rules (دالة pv)
import { fs } from "./firebase.js?v=20261129192447";
import { ref } from "./data.js?v=20261129192447";

export const PORTAL_KEYS = {
  student: [["profile", true], ["courses", true], ["schedule", true], ["attendance", true], ["evaluations", true], ["notes", false], ["finance", true], ["content", true], ["discipline", true]],
  instructor: [["profile", true], ["groups", true], ["schedule", true], ["students", true], ["attendance", true], ["takeAttendance", false], ["dues", false]]
};

export async function loadVisibility() {
  let saved = {};
  try { const s = await fs.getDoc(ref("settings", "portal")); saved = s.exists() ? s.data() : {}; } catch (e) { saved = {}; }
  const out = {};
  for (const who of Object.keys(PORTAL_KEYS)) {
    out[who] = {};
    for (const [k, def] of PORTAL_KEYS[who]) out[who][k] = saved[who] && typeof saved[who][k] === "boolean" ? saved[who][k] : def;
  }
  return out;
}
