import { auth, googleProvider } from "./firebase-config.js";
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// عناصر الصفحة
const authScreen = document.getElementById("authScreen");
const appContainer = document.getElementById("app");
const loginBtn = document.getElementById("loginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const loginStatus = document.getElementById("loginStatus");
const welcomeUser = document.getElementById("welcomeUser");
const themeToggle = document.getElementById("themeToggle");

// 1. تسجيل الدخول بحساب Google
loginBtn.addEventListener("click", async () => {
  loginStatus.textContent = "جارٍ تسجيل الدخول...";
  try {
    await signInWithPopup(auth, googleProvider);
    loginStatus.textContent = "";
  } catch (error) {
    console.error(error);
    if (error.code === "auth/unauthorized-domain") {
      loginStatus.textContent = "خطأ: أضف نطاق bomh.github.io في إعدادات Firebase Authentication.";
    } else {
      loginStatus.textContent = "تعذر تسجيل الدخول: " + error.message;
    }
  }
});

// 2. تسجيل الخروج
logoutBtn.addEventListener("click", async () => {
  await signOut(auth);
});

// 3. مراقبة حالة المستخدم تلقائياً
onAuthStateChanged(auth, (user) => {
  if (user) {
    authScreen.hidden = true;
    appContainer.hidden = false;
    welcomeUser.textContent = `مرحباً ${user.displayName || "بك"} في`;
  } else {
    authScreen.hidden = false;
    appContainer.hidden = true;
  }
});

// 4. تبديل الوضع الليلي والنهاري
const savedTheme = localStorage.getItem("ram_theme") || "dark";
document.documentElement.setAttribute("data-theme", savedTheme);
themeToggle.textContent = savedTheme === "dark" ? "☀️" : "🌙";

themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("ram_theme", next);
  themeToggle.textContent = next === "dark" ? "☀️" : "🌙";
});

// 5. تفعيل أزرار التنقل السفلية
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  });
});
