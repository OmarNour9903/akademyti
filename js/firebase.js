import { firebaseConfig, SDK } from "./config.js?v=20261220100009";

// وضع التجربة: البيانات جوه المتصفح بدل Firebase (شوف js/demo/mock.js)
export const DEMO = (() => { try { return sessionStorage.getItem("akd_demo") === "1"; } catch (e) { return false; } })();

let app = null, auth, db, authMod, fs, createAccount;
if (DEMO) {
  const m = await import("./demo/mock.js?v=20261220100009");
  ({ auth, db, authMod, fs, createAccount } = m);
} else {
  // الثلاث ملفات بيتحملوا مع بعض بدل ورا بعض (أسرع في أول فتح)
  const [{ initializeApp, deleteApp }, am, fsm] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
  ]);
  authMod = am; fs = fsm;
  app = initializeApp(firebaseConfig);
  auth = authMod.getAuth(app);
  db = fs.getFirestore(app);
  // إنشاء حساب لمستخدم تاني من غير ما المستخدم الحالي يخرج من حسابه
  createAccount = async (email, password) => {
    const secondary = initializeApp(firebaseConfig, "secondary-" + Date.now());
    const secAuth = authMod.getAuth(secondary);
    try {
      const cred = await authMod.createUserWithEmailAndPassword(secAuth, email, password);
      return cred.user.uid;
    } finally {
      await authMod.signOut(secAuth).catch(() => {});
      await deleteApp(secondary).catch(() => {});
    }
  };
}
export { app, auth, db, authMod, fs, createAccount };
