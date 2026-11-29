import { firebaseConfig, SDK } from "./config.js?v=20261129201348";
// الثلاث ملفات بيتحملوا مع بعض بدل ورا بعض (أسرع في أول فتح)
const [{ initializeApp, deleteApp }, authMod, fs] = await Promise.all([
  import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
]);

export const app = initializeApp(firebaseConfig);
export const auth = authMod.getAuth(app);
export const db = fs.getFirestore(app);
export { authMod, fs };

// إنشاء حساب لمستخدم تاني من غير ما المستخدم الحالي يخرج من حسابه
export async function createAccount(email, password) {
  const secondary = initializeApp(firebaseConfig, "secondary-" + Date.now());
  const secAuth = authMod.getAuth(secondary);
  try {
    const cred = await authMod.createUserWithEmailAndPassword(secAuth, email, password);
    return cred.user.uid;
  } finally {
    await authMod.signOut(secAuth).catch(() => {});
    await deleteApp(secondary).catch(() => {});
  }
}
