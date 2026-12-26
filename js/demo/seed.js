// بيانات الأكاديمية التجريبية: بتتعمل جديدة لكل زائر، والتواريخ محسوبة من النهارده
// (فيه محاضرة النهارده، وأقساط متأخرة، وطلبات دفع مستنية المراجعة)
export const DEMO_TENANT = "demo";
// لما البيانات التجريبية تتغير، الرقم ده بيزيد: أي زائر عنده نسخة أقدم بتتعمله نسخة جديدة
export const SEED_VERSION = 2;

export function seedDemo() {
  const T = (c, id) => `tenants/${DEMO_TENANT}/${c}/${id}`;
  const out = {};
  const put = (path, data) => { out[path] = data; };
  // أرقام عشوائية ثابتة عشان كل زائر يشوف نفس الشكل
  let seed = 20261213;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const day = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
  const ts = (dateStr, h = 11) => ({ __ts: new Date(`${dateStr}T${pad(h)}:00:00`).getTime() });
  const r2 = (n) => Math.round(n * 100) / 100;
  const year = today.getFullYear();
  const AR_DAYS = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
  const time12 = (t) => { const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + pad(m) : ""} ${h < 12 ? "ص" : "م"}`; };

  // ===== الأكاديمية والمستخدمين =====
  const ACADEMY = "أكاديمية المستقبل (تجريبية)";
  put(`tenants/${DEMO_TENANT}`, { name: ACADEMY, status: "active", adminUid: "u_admin", adminEmail: "admin@demo.akademyti", plan: "demo", createdAt: ts(iso(day(-90))) });
  put(T("settings", "general"), { name: ACADEMY, lang: "ar" });
  put(T("settings", "attendance"), { late: 50, early: 50, lateAfter: 15 });
  put(T("settings", "portal"), { student: { notes: true }, instructor: { takeAttendance: true, dues: true } });
  put(T("settings", "migrations"), { p4: true });
  put(T("settings", "onboarding"), { hidden: true });

  const DEPTS = {
    d_rec: { name: "الاستقبال", perms: { students: ["view", "add", "edit"], enrollments: ["view", "add", "edit"], payments: ["view", "add"], sessions: ["view", "edit"], groups: ["view"], courses: ["view"], instructors: ["view"], discipline: ["view", "add"], evaluations: ["view"], clients: ["view", "add", "edit"], roomBookings: ["view", "add", "edit"], workspaceVisits: ["view", "add", "edit"] }, special: ["transferStudent"] },
    d_acc: { name: "الحسابات", perms: { payments: ["view", "add"], expenses: ["view", "add"], enrollments: ["view"], students: ["view"], reports: ["view"], groups: ["view"], courses: ["view"], instructors: ["view"], clients: ["view"], roomBookings: ["view", "edit"], workspaceVisits: ["view", "edit"] }, special: ["refund", "discount"] },
    d_aca: { name: "الشؤون الأكاديمية", perms: { courses: ["view", "add", "edit"], groups: ["view", "add", "edit"], sessions: ["view", "add", "edit", "delete"], content: ["view", "add", "edit", "delete"], links: ["add", "edit", "delete"], evaluations: ["view", "add", "edit"], discipline: ["view", "add", "edit"], students: ["view"], instructors: ["view", "add", "edit"] }, special: ["overrideCapacity"] }
  };
  Object.entries(DEPTS).forEach(([id, d]) => put(T("departments", id), { ...d, deleted: false, createdAt: ts(iso(day(-90))) }));

  // ===== الفروع والقاعات =====
  const BR = {
    b1: { name: "فرع مدينة نصر", address: "شارع عباس العقاد", phone: "0222600001", areas: ["مدينة نصر", "مصر الجديدة", "التجمع"], isMain: true },
    b2: { name: "فرع المعادي", address: "شارع 9، المعادي", phone: "0225200002", areas: ["المعادي", "الدقي", "6 أكتوبر"], isMain: false }
  };
  Object.entries(BR).forEach(([id, b], i) => put(T("branches", id), { ...b, ownHours: false, openTime: "10:00", closeTime: "22:00", deleted: false, createdAt: ts(iso(day(-95 + i))) }));
  [["r1", "b1", "قاعة 1", 20, 150], ["r2", "b1", "قاعة 2", 14, 120], ["r3", "b2", "القاعة الكبيرة", 24, 200], ["r4", "b2", "قاعة الكمبيوتر", 12, 180], ["r5", "b1", "مساحة العمل المشتركة", 12, 0]]
    .forEach(([id, branchId, name, capacity, hourPrice]) => put(T("rooms", id), { branchId, name, capacity, hourPrice, deleted: false, createdAt: ts(iso(day(-95))) }));

  put("users/u_admin", { tenantId: DEMO_TENANT, type: "admin", name: "هشام فؤاد", email: "admin@demo.akademyti", status: "active" });
  // الاستقبال: كل موظفة على فرع، والحسابات مشتركة بين الفرعين، والشؤون الأكاديمية على كل الفروع
  const EMPS = [
    ["e1", "u_emp1", "EMP-0001", "منى علي", "d_rec", "01091110001", { allBranches: false, branchIds: ["b1"] }],
    ["e2", "u_emp2", "EMP-0002", "محمود حسن", "d_acc", "01091110002", { allBranches: false, branchIds: ["b1", "b2"] }],
    ["e3", "u_emp3", "EMP-0003", "ريم خالد", "d_aca", "01091110003", { allBranches: true, branchIds: [] }],
    ["e4", "u_emp4", "EMP-0004", "سارة محمود", "d_rec", "01091110004", { allBranches: false, branchIds: ["b2"] }]
  ];
  EMPS.forEach(([id, uid, code, name, dep, phone, access]) => {
    const email = `${uid.replace("u_", "")}@demo.akademyti`;
    put(T("employees", id), { code, name, email, phone, departmentId: dep, uid, status: "active", overrides: {}, specialOverrides: {}, ...access, deleted: false, createdAt: ts(iso(day(-80))) });
    put(`users/${uid}`, { tenantId: DEMO_TENANT, type: "employee", refId: id, name, email, status: "active", perms: DEPTS[dep].perms, special: DEPTS[dep].special, ...access });
  });

  // ===== الخزن =====
  const TR = { cash: "الخزنة الرئيسية (كاش)", bank: "حساب البنك", wallet: "محفظة فودافون كاش" };
  const fullAcc = { viewBalance: true, viewTx: true, deposit: true, withdraw: true, transfer: true };
  const access = {
    cash: { u_emp1: { deposit: true, viewBalance: true }, u_emp2: fullAcc },
    bank: { u_emp2: fullAcc },
    wallet: { u_emp1: { deposit: true }, u_emp4: { deposit: true, viewBalance: true }, u_emp2: fullAcc }
  };
  const TB = { cash: "b1", bank: "b1", wallet: "b2" };
  const balance = { cash: 0, bank: 0, wallet: 0 };
  Object.entries(TR).forEach(([id, name]) => {
    put(T("treasuries", id), { name, members: Object.keys(access[id]), access: access[id], branchId: TB[id], deleted: false, createdAt: ts(iso(day(-90))) });
    put(T("treasuryNames", id), { name, branchId: TB[id] });
  });
  put(T("settings", "paymentMethods"), { list: [
    { id: "pm1", type: "instapay", title: "إنستاباي", accountName: "أكاديمية المستقبل", number: "futureacademy@instapay", bankName: "", iban: "", notes: "حوّل المبلغ واكتب كودك في الملاحظات.", treasuryId: "bank", active: true },
    { id: "pm2", type: "vodafone", title: "فودافون كاش", accountName: "أكاديمية المستقبل", number: "01090000000", bankName: "", iban: "", notes: "", treasuryId: "wallet", active: true },
    { id: "pm3", type: "transfer", title: "تحويل بنكي", accountName: "أكاديمية المستقبل للتدريب", number: "1234567890", bankName: "بنك مصر", iban: "EG000000000000000000000000000", notes: "", treasuryId: "bank", active: true }
  ] });
  ["إيجار", "مرتبات", "إعلانات", "أدوات وخامات"].forEach((name, i) => put(T("expenseCategories", "cat" + (i + 1)), { name, deleted: false }));

  // ===== الكورسات والمحاضرين =====
  const COURSES = [
    ["c1", "CRS-0001", "تطوير مواقع الويب", "Web Development", "برمجة", 3000, 24, 12],
    ["c2", "CRS-0002", "التصميم الجرافيكي", "Graphic Design", "تصميم", 2400, 20, 10],
    ["c3", "CRS-0003", "إنجليزي محادثة", "Conversational English", "لغات", 1800, 16, 8]
  ];
  COURSES.forEach(([id, code, name, nameEn, category, price, durationHours, sessionsCount]) =>
    put(T("courses", id), { code, name, nameEn, category, price, durationHours, sessionsCount, status: "available", description: "", deleted: false, createdAt: ts(iso(day(-85))) }));
  const INST = [
    ["i1", "INS-0001", "م. كريم عادل", "تطوير الويب", "01092220001", "hourly", 150, "u_ins1"],
    ["i2", "INS-0002", "أ. منى سعيد", "التصميم", "01092220002", "percentage", 30, "u_ins2"],
    ["i3", "INS-0003", "أ. سارة فؤاد", "اللغة الإنجليزية", "01092220003", "perStudent", 200, ""]
  ];
  INST.forEach(([id, code, name, specialty, phone, payType, payAmount, uid]) => {
    const email = `${id}@demo.akademyti`;
    put(T("instructors", id), { code, name, specialty, phone, email, qualifications: "", status: "active", payType, payAmount, bio: "", ...(uid ? { uid } : {}), deleted: false, createdAt: ts(iso(day(-85))) });
    if (uid) put(`users/${uid}`, { tenantId: DEMO_TENANT, type: "instructor", refId: id, name, email, status: "active" });
  });

  // ===== المجموعات والمحاضرات =====
  const wd = (n) => day(n).getDay();
  const GROUPS = [
    // id, course, code, status, startOffset, days, start, end, inst, mode, location/link
    ["g1", "c1", "CRS-0001-G01", "running", -35, [wd(0), wd(3)], "18:00", "20:00", "i1", "offline", "قاعة 1"],
    ["g2", "c1", "CRS-0001-G02", "open", 10, [wd(10), wd(13)], "15:00", "17:00", "i1", "offline", "قاعة 1"],
    ["g3", "c2", "CRS-0002-G01", "running", -22, [wd(1), wd(4)], "16:00", "18:00", "i2", "online", ""],
    ["g4", "c3", "CRS-0003-G01", "running", -15, [wd(2), wd(5)], "19:00", "21:00", "i3", "offline", "قاعة 2"]
  ];
  const GROUP_PLACE = { g1: ["b1", "r1"], g2: ["b1", "r2"], g3: ["", ""], g4: ["b2", "r3"] };
  const course = (cid) => COURSES.find((c) => c[0] === cid);
  const inst = (iid) => INST.find((x) => x[0] === iid);
  const groups = {};
  GROUPS.forEach(([id, cid, code, status, off, days, start, end, iid, mode, loc]) => {
    const c = course(cid), ins = inst(iid);
    const sorted = [6, 0, 1, 2, 3, 4, 5].filter((d) => days.includes(d));
    const schedule = `${sorted.map((d) => AR_DAYS[d]).join(" و")} ${time12(start)} – ${time12(end)}`;
    groups[id] = { id, cid, code, status, start: iso(day(off)), days, startTime: start, endTime: end, iid, mode, courseName: c[2], price: c[5], count: c[7] };
    put(T("groups", id), {
      code, courseId: cid, courseCode: c[1], courseName: c[2], name: c[2], status, startDate: iso(day(off)), endDate: "",
      schedule, scheduleMode: "fixed", scheduleDays: sorted, startTime: start, endTime: end, mode, capacity: 15, enrolledCount: 0,
      location: mode === "online" ? "" : loc, price: c[5], instructorIds: [iid], instructorNames: [ins[2]],
      link: mode === "online" ? "https://meet.google.com/demo-design-class" : "", sessionLinks: {},
      branchId: GROUP_PLACE[id][0], roomId: GROUP_PLACE[id][1],
      waGroup: id === "g1" ? "https://chat.whatsapp.com/DemoWebGroup01" : "", deleted: false, createdAt: ts(iso(day(off - 20)))
    });
  });
  put(T("counters", "groups_c1"), { n: 2 }); put(T("counters", "groups_c2"), { n: 1 }); put(T("counters", "groups_c3"), { n: 1 });
  put(T("counters", "courses"), { n: 3 }); put(T("counters", "instructors"), { n: 3 }); put(T("counters", "employees"), { n: 3 });

  // ===== الطلاب =====
  const NAMES = ["أحمد سامي", "يوسف طارق", "مريم عادل", "سلمى أحمد", "عمر خالد", "نور الهدى محمد", "مصطفى إبراهيم", "هنا وليد", "زياد شريف", "فرح ممدوح",
    "كريم أشرف", "جنى حسام", "آدم محمود", "ملك سامح", "إياد هشام", "رنا مجدي", "حمزة عمرو", "لارا طارق", "سيف الدين علي", "ياسمين رأفت", "مازن عصام", "تسنيم ناصر", "علي حسن", "روان سعيد"];
  const UNIS = [["جامعة القاهرة", "حاسبات ومعلومات"], ["جامعة عين شمس", "تجارة"], ["جامعة حلوان", "فنون تطبيقية"], ["جامعة الأزهر", "هندسة"], ["الجامعة الألمانية", "إدارة أعمال"]];
  const students = NAMES.map((name, i) => {
    const id = "s" + pad(i + 1), u = UNIS[i % UNIS.length];
    const doc = { code: `STD-${String(i + 1).padStart(5, "0")}`, name, phone: `0109333${String(1000 + i).slice(-4)}`, email: `student${i + 1}@demo.akademyti`,
      birthDate: iso(new Date(2002 + (i % 5), i % 12, 5 + (i % 20))), university: u[0], faculty: u[1], year: ["الأولى", "التانية", "التالتة", "الرابعة"][i % 4],
      address: ["مدينة نصر", "المعادي", "الدقي", "مصر الجديدة", "6 أكتوبر"][i % 5], area: ["مدينة نصر", "المعادي", "الدقي", "مصر الجديدة", "6 أكتوبر"][i % 5], branchId: "b1", status: "active", notes: "", courseIds: [], deleted: false, createdAt: ts(iso(day(-60 + i))) };
    put(T("students", id), doc);
    return { id, ...doc };
  });
  put(T("counters", "students"), { n: students.length });
  put("users/u_stu1", { tenantId: DEMO_TENANT, type: "student", refId: "s01", name: students[0].name, email: students[0].email, status: "active" });
  out[T("students", "s01")].uid = "u_stu1";

  // ===== الاشتراكات والأقساط والدفعات =====
  // plan: كام قسط اتدفع من 3. "late" = القسط اللي ميعاده عدّى ولسه ما اتدفعش
  const ENR = [
    ["g1", "s01", 1], ["g1", "s02", 3], ["g1", "s03", 2, 300, "أخوات (مريم وسلمى)"], ["g1", "s04", 2, 300, "أخوات (مريم وسلمى)"], ["g1", "s05", 1], ["g1", "s06", 3], ["g1", "s07", 0], ["g1", "s08", 2],
    ["g3", "s01", 1], ["g3", "s09", 3], ["g3", "s10", 1, 240, "خصم الحجز المبكر"], ["g3", "s11", 2], ["g3", "s12", 0], ["g3", "s13", 1], ["g3", "s14", 3],
    ["g4", "s15", 1], ["g4", "s16", 1], ["g4", "s17", 3], ["g4", "s18", 0], ["g4", "s19", 1], ["g4", "s20", 2], ["g4", "s21", 1],
    ["g2", "s22", 1], ["g2", "s23", 0],
    // طالب فرعه الأساسي مدينة نصر ومشترك كمان في مجموعة في المعادي
    ["g4", "s02", 1]
  ];
  const RECEPTION = { name: "منى علي", uid: "u_emp1" };
  let trx = 0, payN = 0;
  const trxCode = () => `TRX-${year}-${String(++trx).padStart(6, "0")}`;
  const METHODS = [["cash", "cash"], ["instapay", "bank"], ["vodafone", "wallet"], ["cash", "cash"], ["transfer", "bank"]];
  const enrolls = [];
  ENR.forEach(([gid, sid, paidCount, discount = 0, reason = ""], k) => {
    const g = groups[gid], s = students.find((x) => x.id === sid);
    const id = "e" + pad(k + 1);
    const finalPrice = g.price - discount;
    const base = Math.floor((finalPrice / 3) * 100) / 100;
    const installments = [0, 1, 2].map((n) => { const d = new Date(g.start + "T12:00:00"); d.setMonth(d.getMonth() + n); return { no: n + 1, amount: n === 2 ? r2(finalPrice - base * 2) : base, dueDate: iso(d), paid: 0 }; });
    let paid = 0;
    for (let n = 0; n < paidCount; n++) {
      const inst = installments[n];
      inst.paid = inst.amount; paid = r2(paid + inst.amount);
      const [method, tr] = METHODS[(k + n) % METHODS.length];
      const date = inst.dueDate <= iso(today) ? inst.dueDate : iso(day(-1));
      const pid = "p" + String(++payN).padStart(3, "0");
      balance[tr] += inst.amount;
      put(T("payments", pid), {
        code: trxCode(), type: "income", amount: inst.amount, method, date, notes: "", enrollmentId: id, installmentNo: inst.no,
        studentId: sid, studentCode: s.code, studentName: s.name, groupId: gid, groupCode: g.code, courseId: g.cid, courseName: g.courseName,
        treasuryId: tr, treasuryName: TR[tr], receivedBy: RECEPTION.name, receivedByUid: RECEPTION.uid, remainingAfter: r2(finalPrice - paid), createdAt: ts(date, 13)
      });
    }
    const doc = {
      studentId: sid, studentCode: s.code, studentName: s.name, groupId: gid, groupCode: g.code, courseId: g.cid, courseName: g.courseName,
      originalPrice: g.price, discount, discountReason: reason, discountBy: discount ? "محمود حسن" : "", finalPrice, paid, installments,
      status: "active", deleted: false, createdAt: ts(g.start < iso(today) ? iso(day(-40 + k)) : iso(day(-3)), 10), createdBy: RECEPTION.name
    };
    put(T("enrollments", id), doc);
    enrolls.push({ id, ...doc });
    out[T("groups", gid)].enrolledCount += 1;
    const st = out[T("students", sid)];
    if (!st.courseIds.includes(g.cid)) st.courseIds.push(g.cid);
    // الفرع الأساسي = فرع أول مجموعة حضوري اشترك فيها
    if (!st._b && GROUP_PLACE[gid][0]) { st.branchId = GROUP_PLACE[gid][0]; st._b = 1; }
    if (GROUP_PLACE[gid][0]) st._bs = [...(st._bs || []), GROUP_PLACE[gid][0]];
  });
  // اشتراك ملغي (عشان يبان شكل الإلغاء والاسترداد)
  {
    const s = students.find((x) => x.id === "s24"), g = groups.g4;
    const pid = "p" + String(++payN).padStart(3, "0");
    balance.cash += 600;
    put(T("payments", pid), { code: trxCode(), type: "income", amount: 600, method: "cash", date: g.start, notes: "", enrollmentId: "e99", installmentNo: 1,
      studentId: s.id, studentCode: s.code, studentName: s.name, groupId: "g4", groupCode: g.code, courseId: g.cid, courseName: g.courseName,
      treasuryId: "cash", treasuryName: TR.cash, receivedBy: RECEPTION.name, receivedByUid: RECEPTION.uid, remainingAfter: 1200, createdAt: ts(g.start, 13) });
    balance.cash -= 300;
    put(T("transactions", "t_ref1"), { type: "refund", amount: 300, treasuryId: "cash", treasuryName: TR.cash, deltas: { cash: -300 }, reason: "ظروف سفر", date: iso(day(-8)),
      enrollmentId: "e99", studentId: s.id, studentCode: s.code, studentName: s.name, groupId: "g4", code: trxCode(), createdBy: "هشام فؤاد", createdByUid: "u_admin", createdAt: ts(iso(day(-8))) });
    put(T("enrollments", "e99"), { studentId: s.id, studentCode: s.code, studentName: s.name, groupId: "g4", groupCode: g.code, courseId: g.cid, courseName: g.courseName,
      originalPrice: g.price, discount: 0, discountReason: "", discountBy: "", finalPrice: g.price, paid: 600,
      installments: [{ no: 1, amount: 600, dueDate: g.start, paid: 600 }, { no: 2, amount: 600, dueDate: iso(day(15)), paid: 0 }, { no: 3, amount: 600, dueDate: iso(day(45)), paid: 0 }],
      status: "cancelled", cancelReason: "ظروف سفر", cancelledBy: "هشام فؤاد", cancelledAt: ts(iso(day(-8))), refunded: 300, lastRefundId: "t_ref1", deleted: false, createdAt: ts(g.start), createdBy: RECEPTION.name });
  }

  Object.keys(out).filter((k) => k.includes("/students/")).forEach((k) => {
    const s = out[k];
    s.branchIds = [...new Set([s.branchId, ...(s._bs || [])])];
    delete s._b; delete s._bs;
  });

  // ===== المصروفات =====
  const EXP = [["bank", 4000, "إيجار الشهر", "cat1", "إيجار", -20], ["wallet", 900, "إعلانات فيسبوك", "cat3", "إعلانات", -12], ["cash", 450, "أقلام وورق للقاعات", "cat4", "أدوات وخامات", -6], ["bank", 1500, "مستحقات م. كريم عادل", "cat2", "مرتبات", -3]];
  EXP.forEach(([tr, amount, reason, catId, catName, off], i) => {
    balance[tr] -= amount;
    put(T("transactions", "t" + (i + 1)), { type: "expense", amount, treasuryId: tr, treasuryName: TR[tr], deltas: { [tr]: -amount }, date: iso(day(off)), reason, categoryId: catId, categoryName: catName,
      groupId: i === 3 ? "g1" : "", groupCode: i === 3 ? "CRS-0001-G01" : "", courseId: i === 3 ? "c1" : "", instructorId: i === 3 ? "i1" : "", instructorName: i === 3 ? "م. كريم عادل" : "",
      code: trxCode(), createdBy: "محمود حسن", createdByUid: "u_emp2", createdAt: ts(iso(day(off))) });
  });
  // ===== تأجير القاعات والـ Workspace والعملاء =====
  put(T("settings", "rental"), { roomsOn: true, workspaceOn: true, depositRequired: false, openTime: "10:00", closeTime: "22:00", ws: { mode: "room", roomId: "r5", seats: 12, hourPrice: 25, dayPrice: 120 } });
  const CL = [["cl1", "CL-0001", "د. هالة منصور", "doctor", "01001230001"], ["cl2", "CL-0002", "شركة نماء للتدريب", "company", "01001230002"], ["cl3", "CL-0003", "أ. طارق يوسف", "teacher", "01001230003"],
    ["cl4", "CL-0004", "يوسف عماد", "student", "01001230004"], ["cl5", "CL-0005", "نادين شريف", "other", "01001230005"]];
  CL.forEach(([id, code, name, kind, phone], i) => put(T("clients", id), { code, name, kind, kindOther: kind === "other" ? "فريلانسر" : "", phone, notes: "", status: "active", deleted: false, createdAt: ts(iso(day(-30 + i))) }));
  const ROOM = { r1: ["قاعة 1", "b1", 150], r2: ["قاعة 2", "b1", 120], r3: ["القاعة الكبيرة", "b2", 200] };
  let bk = 0;
  const booking = (id, cl, room, off, start, end, purpose, paid, extra = {}) => {
    const c = CL.find((x) => x[0] === cl), [roomName, branchId, price] = ROOM[room];
    const [h1, m1] = start.split(":").map(Number), [h2, m2] = end.split(":").map(Number);
    const hrs = r2((h2 * 60 + m2 - h1 * 60 - m1) / 60), amount = r2(hrs * price), date = iso(day(off));
    const code = `BK-${String(++bk).padStart(5, "0")}`;
    const payments = [];
    if (paid > 0) {
      const txId = "t_bk" + bk; balance.cash += paid;
      put(T("transactions", txId), { type: "rental", amount: paid, treasuryId: "cash", treasuryName: TR.cash, deltas: { cash: paid }, date: iso(day(Math.min(off, 0) - 2)), bookingId: id, bookingCode: code, clientName: c[2],
        reason: `تأجير قاعات ${code} — ${c[2]}`, code: trxCode(), createdBy: "منى علي", createdByUid: "u_emp1", createdAt: ts(iso(day(Math.min(off, 0) - 2)), 12) });
      payments.push({ txId, amount: paid, date: iso(day(Math.min(off, 0) - 2)), treasuryName: TR.cash, by: "منى علي" });
    }
    put(T("roomBookings", id), { code, roomId: room, roomName, branchId, date, start, end, hours: hrs, hourPrice: price, gross: amount, discount: 0, amount, paid, refunded: 0, payments,
      clientId: cl, clientCode: c[1], clientName: c[2], phone: c[4], purpose, notes: "", status: "confirmed", seriesId: "", seriesIndex: 1, seriesCount: 1,
      createdBy: "منى علي", createdByUid: "u_emp1", deleted: false, createdAt: ts(iso(day(Math.min(off, 0) - 3))), ...extra });
  };
  booking("bk1", "cl1", "r2", 0, "12:00", "14:00", "محاضرة خاصة لطلبة طب", 240);
  booking("bk2", "cl2", "r1", 1, "11:00", "15:30", "ورشة تدريب موظفين", 300);
  booking("bk3", "cl3", "r2", 2, "12:00", "13:30", "حصة مراجعة", 0);
  [0, 1, 2].forEach((w) => booking("bk_s" + w, "cl3", "r3", 3 + 7 * w, "12:00", "14:00", "كورس أسبوعي", w === 0 ? 400 : 0, { seriesId: "ser1", seriesIndex: w + 1, seriesCount: 3 }));
  booking("bk6", "cl5", "r1", -2, "12:00", "13:00", "تصوير فيديو", 0, { status: "cancelled", cancelReason: "العميل اعتذر", cancelledBy: "منى علي" });
  put(T("counters", "roomBookings"), { n: bk });
  put(T("counters", "clients"), { n: CL.length });
  // الـ Workspace: اتنين جوه دلوقتي، وزيارات خلصت الأيام اللي فاتت
  const nowMs = Date.now();
  const hm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  let wsn = 0;
  const visit = (cl, inMs, outMs, paid) => {
    const c = CL.find((x) => x[0] === cl), id = "ws" + (++wsn), code = `WS-${String(wsn).padStart(5, "0")}`;
    const base = { code, clientId: cl, clientCode: c[1], clientName: c[2], phone: c[4], date: iso(new Date(inMs)), checkIn: hm(inMs), checkInMs: inMs, hourPrice: 25, dayPrice: 120, roomId: "r5", notes: "",
      createdBy: "منى علي", createdByUid: "u_emp1", deleted: false, createdAt: { __ts: inMs } };
    if (!outMs) { put(T("workspaceVisits", id), { ...base, status: "in", paid: 0, payments: [] }); return; }
    const hrs = r2((outMs - inMs) / 3600000), amount = Math.min(r2(hrs * 25), 120);
    const payments = [];
    if (paid) {
      const txId = "t_ws" + wsn; balance.cash += paid;
      put(T("transactions", txId), { type: "workspace", amount: paid, treasuryId: "cash", treasuryName: TR.cash, deltas: { cash: paid }, date: iso(new Date(outMs)), visitId: id, visitCode: code, clientName: c[2],
        reason: `Workspace ${code} — ${c[2]}`, code: trxCode(), createdBy: "منى علي", createdByUid: "u_emp1", createdAt: { __ts: outMs } });
      payments.push({ txId, amount: paid, date: iso(new Date(outMs)), treasuryName: TR.cash, by: "منى علي" });
    }
    put(T("workspaceVisits", id), { ...base, status: "out", checkOut: hm(outMs), checkOutMs: outMs, hours: hrs, gross: amount, discount: 0, amount, paid, payments });
  };
  const H = 3600000, dayStart = (n) => { const d = day(n); d.setHours(11, 0, 0, 0); return d.getTime(); };
  visit("cl4", dayStart(-3), dayStart(-3) + 3 * H, 75);
  visit("cl5", dayStart(-2), dayStart(-2) + 7.5 * H, 120);
  visit("cl4", dayStart(-1) + H, dayStart(-1) + 3.5 * H, 0);
  visit("cl4", nowMs - 2.25 * H, null);
  visit("cl5", nowMs - 50 * 60000, null);
  put(T("counters", "workspaceVisits"), { n: wsn });

  Object.entries(balance).forEach(([id, b]) => put(T("treasuryBalances", id), { balance: r2(b), lastTxId: "", lastTxColl: "" }));
  put(T("counters", `trx_${year}`), { n: trx });

  // ===== المحاضرات والحضور =====
  const TOPICS = {
    c1: ["مقدمة في HTML", "عناصر الصفحة والجداول", "أساسيات CSS", "Flexbox", "Grid", "Bootstrap", "JavaScript 1", "JavaScript 2", "DOM", "مشروع صغير", "النشر على الإنترنت", "المشروع النهائي"],
    c2: ["مبادئ التصميم", "الألوان", "الخطوط", "Photoshop 1", "Photoshop 2", "Illustrator 1", "Illustrator 2", "الهوية البصرية", "السوشيال ميديا", "المشروع النهائي"],
    c3: ["التعارف والتقديم", "الحياة اليومية", "في المطعم", "السفر", "الشغل والمقابلات", "التليفون", "النقاش", "العرض النهائي"]
  };
  const hours = (a, b) => { const [h1, m1] = a.split(":").map(Number), [h2, m2] = b.split(":").map(Number); return r2((h2 * 60 + m2 - h1 * 60 - m1) / 60); };
  Object.values(groups).forEach((g) => {
    if (g.status !== "running" && g.status !== "open") return;
    const roster = enrolls.filter((e) => e.groupId === g.id);
    const ins = inst(g.iid);
    let d = new Date(g.start + "T12:00:00"), no = 0;
    while (no < g.count) {
      if (g.days.includes(d.getDay())) {
        no++;
        const date = iso(d), past = date < iso(today);
        const attendance = {}, names = {};
        if (past) roster.forEach((e) => {
          const r = rnd();
          const s = r < 0.72 ? "present" : r < 0.84 ? "late" : r < 0.9 ? "early" : "absent";
          const x = s !== "present" && rnd() < 0.35;
          attendance[e.studentId] = { s, x, r: x ? (s === "absent" ? "مرض" : "مواصلات") : "" };
          names[e.studentId] = e.studentName;
        });
        put(T("sessions", `${g.id}_${pad(no)}`), {
          no, date, topic: TOPICS[g.cid][no - 1] || "", notes: "", startTime: g.startTime, endTime: g.endTime, hours: hours(g.startTime, g.endTime),
          instructorId: g.iid, instructorName: ins[2], instructorIds: [g.iid], groupId: g.id, groupCode: g.code, courseId: g.cid, courseName: g.courseName,
          attendance, studentIds: Object.keys(attendance), names, ...(past ? { takenBy: "منى علي", takenAt: ts(date, 20) } : {}),
          deleted: false, createdAt: ts(g.start, 9), createdBy: "ريم خالد"
        });
      }
      d.setDate(d.getDate() + 1);
      if (d - new Date(g.start) > 1000 * 60 * 60 * 24 * 120) break;
    }
  });

  // ===== التقييم والانضباط والمحتوى =====
  [["e02", 9, "ممتاز في التطبيق العملي"], ["e03", 8, ""], ["e06", 9.5, "من أحسن الطلاب في المجموعة"], ["e01", 7, "محتاج يركز في الواجبات"], ["e10", 8.5, ""], ["e17", 9, "نطقه ممتاز"]].forEach(([eid, p, notes]) => {
    const e = enrolls.find((x) => x.id === eid);
    put(T("evaluations", eid), { attendanceGrade: null, participationGrade: p, notes, updatedBy: "ريم خالد", updatedAt: ts(iso(day(-2))), enrollmentId: eid, studentId: e.studentId, studentCode: e.studentCode, studentName: e.studentName,
      groupId: e.groupId, groupCode: e.groupCode, courseId: e.courseId, courseName: e.courseName, deleted: false, createdAt: ts(iso(day(-2))) });
  });
  put(T("discipline", "dc1"), { studentId: "s05", studentCode: students[4].code, studentName: students[4].name, type: "warning", reason: "تأخير متكرر عن المحاضرات", date: iso(day(-6)),
    courseId: "c1", courseName: "تطوير مواقع الويب", by: "ريم خالد", deleted: false, createdAt: ts(iso(day(-6))) });
  [["ct1", "c1", "", "", "منهج الكورس", "pdf", -30], ["ct2", "c1", "g1", "CRS-0001-G01", "شرح Flexbox بالفيديو", "video", -12], ["ct3", "c2", "", "", "ملفات تمرين Photoshop", "file", -10], ["ct4", "c3", "", "", "قايمة كلمات الأسبوع", "link", -4]]
    .forEach(([id, cid, gid, gcode, title, type, off]) => put(T("content", id), { title, url: "https://example.com/demo-content", type, date: iso(day(off)), groupId: gid, groupCode: gcode,
      courseId: cid, courseName: course(cid)[2], by: "ريم خالد", deleted: false, createdAt: ts(iso(day(off))) }));

  // ===== طلبات الدفع الأونلاين (مستنية المراجعة) =====
  const proof = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="520" viewBox="0 0 360 520"><rect width="360" height="520" fill="#f4f6f8"/><rect x="20" y="20" width="320" height="480" rx="18" fill="#fff" stroke="#d0d7de"/><text x="180" y="90" font-family="sans-serif" font-size="26" text-anchor="middle" fill="#1f6f43">تم التحويل بنجاح</text><text x="180" y="170" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" fill="#172b3a">800 EGP</text><text x="180" y="240" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#555">InstaPay — صورة تجريبية</text></svg>`);
  [["rq1", "e09", 800, "pm1", "إنستاباي", -1], ["rq2", "e13", 800, "pm2", "فودافون كاش", 0]].forEach(([id, eid, amount, methodId, methodTitle, off]) => {
    const e = enrolls.find((x) => x.id === eid);
    put(T("paymentProofs", "pf_" + id), { studentId: e.studentId, requestId: id, image: proof, createdAt: ts(iso(day(off)), 14) });
    put(T("paymentRequests", id), { studentId: e.studentId, studentCode: e.studentCode, studentName: e.studentName, enrollmentId: eid, courseId: e.courseId, courseName: e.courseName,
      groupId: e.groupId, groupCode: e.groupCode, amount, methodId, methodTitle, methodType: methodId === "pm1" ? "instapay" : "vodafone", treasuryId: methodId === "pm1" ? "bank" : "wallet", ref: "", note: "", proofId: "pf_" + id, status: "pending", date: iso(day(off)), createdAt: ts(iso(day(off)), 14) });
  });

  // ===== الإشعارات =====
  const note = (to, kind, p, link, off, read = false) => put(T("notifications", String(1e13 - (Date.now() + off * 60000)).padStart(13, "0") + "_" + kind), { to, kind, p, link, read, by: "", createdAt: { __ts: Date.now() + off * 60000 } });
  note("student:s01", "content_added", { course: "تطوير مواقع الويب", title: "شرح Flexbox بالفيديو" }, "#course/e01", -60 * 30);
  note("student:s01", "eval_added", { course: "تطوير مواقع الويب", group: "CRS-0001-G01" }, "#course/e01", -60 * 20);
  note("student:s01", "link_changed", { group: "CRS-0002-G01", course: "التصميم الجرافيكي" }, "#course/e09", -90);
  note("instructor:i1", "inst_student", { group: "CRS-0001-G02", course: "تطوير مواقع الويب", student: "علي حسن" }, "#group/g2", -60 * 48);
  note("instructor:i1", "session_changed", { group: "CRS-0001-G01", no: 4, date: iso(day(3)), time: "6 م – 8 م" }, "#group/g1", -120);

  // ===== سجل النشاط =====
  const log = (off, actorName, actorType, action, entity, label) => put(T("auditLog", "a" + String(Object.keys(out).length)), { action, entity, entityId: "", label, before: null, after: null, actorUid: "", actorName, actorType, at: { __ts: Date.now() + off * 60000 } });
  log(-60 * 50, "هشام فؤاد", "admin", "create", "groups", "CRS-0001-G02");
  log(-60 * 30, "ريم خالد", "employee", "create", "content", "شرح Flexbox بالفيديو");
  log(-60 * 26, "منى علي", "employee", "create", "enrollments", "STD-00023 ← CRS-0001-G02");
  log(-60 * 20, "ريم خالد", "employee", "update", "evaluations", "STD-00001 — CRS-0001-G01");
  log(-60 * 5, "محمود حسن", "employee", "create", "transactions", "مستحقات م. كريم عادل — 1500");
  log(-90, "أحمد سامي", "student", "create", "paymentRequests", "STD-00001 — طلب دفع 800");

  return out;
}
