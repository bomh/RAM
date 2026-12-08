import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC0lNtqG2BgGt0CHTF_qdzvT9XCIySw3AI",
  authDomain: "ram-inventory.firebaseapp.com",
  databaseURL: "https://ram-inventory-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "ram-inventory",
  storageBucket: "ram-inventory.firebasestorage.app",
  messagingSenderId: "1029001711573",
  appId: "1:1029001711573:web:5a1fc12672121e511cf75c"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// تفعيل الحفظ المحلي للبيانات (العمل بدون إنترنت ثم المزامنة التلقائية)
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

export { app, auth, googleProvider, db };
