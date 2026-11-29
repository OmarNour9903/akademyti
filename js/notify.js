// إشعارات الطالب والمحاضر جوه البوابة (أيقونة الجرس)
// كل إشعار: { to: "student:<id>" | "instructor:<id>", kind, p (بيانات النص), link (صفحة في البوابة), read }
// رقم المستند بيتبني من الوقت بالعكس، فالأحدث بييجي الأول من غير فهرس إضافي
import { db, fs } from "./firebase.js?v=20261129193419";
import { session, col } from "./data.js?v=20261129193419";

const newId = () => String(1e13 - Date.now()).padStart(13, "0") + "_" + Math.random().toString(36).slice(2, 7);
const clean = (p) => Object.fromEntries(Object.entries(p || {}).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, typeof v === "number" ? v : String(v).slice(0, 200)]));

// list: [{ type: "student"|"instructor", id, kind, p, link }]
// الإشعار حاجة إضافية: لو فشل ما بيوقفش العملية الأصلية
export async function notify(list) {
  try {
    const S = session();
    const items = (list || []).filter((x) => x && x.id && x.kind);
    for (let i = 0; i < items.length; i += 400) {
      const batch = fs.writeBatch(db);
      items.slice(i, i + 400).forEach((x) => batch.set(fs.doc(col("notifications"), newId()), {
        to: `${x.type}:${x.id}`, kind: x.kind, p: clean(x.p), link: x.link || "#home",
        read: false, by: S.profile.name || "", createdAt: fs.serverTimestamp()
      }));
      await batch.commit();
    }
  } catch (e) { console.warn("notify", e.code || e); }
}

export const notifyStudent = (id, kind, p, link) => notify([{ type: "student", id, kind, p, link }]);

export const notifyInstructors = (ids, kind, p, link) => notify((ids || []).map((id) => ({ type: "instructor", id, kind, p, link })));

// الطلاب المشتركين حاليًا في المجموعة
async function groupEnrollments(groupId) {
  const snap = await fs.getDocs(fs.query(col("enrollments"), fs.where("groupId", "==", groupId), fs.where("status", "==", "active")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.deleted);
}

// إشعار لكل طلاب المجموعة (ولمحاضرينها لو instructors = true)
export async function notifyGroup(group, kind, p = {}, { students = true, instructors = true } = {}) {
  try {
    const base = { group: group.code, course: group.courseName, ...p };
    const list = [];
    if (students) (await groupEnrollments(group.id)).forEach((e) => list.push({ type: "student", id: e.studentId, kind, p: base, link: `#course/${e.id}` }));
    if (instructors) (group.instructorIds || []).forEach((id) => list.push({ type: "instructor", id, kind, p: base, link: `#group/${group.id}` }));
    await notify(list);
  } catch (e) { console.warn("notifyGroup", e.code || e); }
}

// محتوى للكورس كله: كل طلاب الكورس المشتركين حاليًا
export async function notifyCourse(courseId, kind, p = {}) {
  try {
    const snap = await fs.getDocs(fs.query(col("enrollments"), fs.where("courseId", "==", courseId), fs.where("status", "==", "active")));
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.deleted)
      .map((e) => ({ type: "student", id: e.studentId, kind, p: { course: e.courseName, group: e.groupCode, ...p }, link: `#course/${e.id}` }));
    await notify(list);
  } catch (e) { console.warn("notifyCourse", e.code || e); }
}
