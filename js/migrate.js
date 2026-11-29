// ترحيل بيانات لمرة واحدة لكل أكاديمية: بيشتغل لوحده أول ما مدير الأكاديمية يفتح السيستم
import { fs } from "./firebase.js?v=20261129141711";
import { col, ref } from "./data.js?v=20261129141711";

const STEPS = {
  // المرحلة 4: كورسات كل طالب (لبوابته)، ومحاضرين كل محاضرة (لبوابة المحاضر)
  async p4() {
    const en = (await fs.getDocs(col("enrollments"))).docs.map((d) => d.data()).filter((x) => !x.deleted && x.status === "active");
    for (const d of (await fs.getDocs(col("students"))).docs) {
      const ids = [...new Set(en.filter((e) => e.studentId === d.id).map((e) => e.courseId))];
      await fs.updateDoc(ref("students", d.id), { courseIds: ids });
    }
    const groups = Object.fromEntries((await fs.getDocs(col("groups"))).docs.map((d) => [d.id, d.data()]));
    for (const d of (await fs.getDocs(col("sessions"))).docs) {
      const x = d.data();
      const ids = [...new Set([...((groups[x.groupId] || {}).instructorIds || []), ...(x.instructorId ? [x.instructorId] : [])])];
      await fs.updateDoc(ref("sessions", d.id), { instructorIds: ids });
    }
  }
};

export async function runMigrations() {
  const r = ref("settings", "migrations");
  const done = (await fs.getDoc(r)).data() || {};
  for (const [name, step] of Object.entries(STEPS)) {
    if (done[name]) continue;
    try {
      await step();
      await fs.setDoc(r, { [name]: true }, { merge: true });
    } catch (e) { console.error("migration", name, e); }
  }
}
