import { auth, googleProvider } from "./firebase-config.js";
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  DEFAULT_PARTS,
  PART_STATUSES,
  PART_QUALITIES,
  generateNextBoxCode,
  fetchPhoneImage,
  compressImageFile
} from "./parts-catalog.js";

import {
  getUserShopProfile,
  createShop,
  joinShop,
  listenToShop,
  removeShopMember,
  leaveCurrentShop,
  listenToDevices,
  listenToCustomParts,
  listenToLogs,
  addDevice,
  updateDeviceParts,
  deleteDevice,
  addGlobalPart
} from "./db.js";

const state = {
  user: null,
  shopId: null,
  shop: null,
  authMode: "login",
  devices: [],
  customParts: [],
  logs: [],
  currentPage: "home",
  selectedPartFilter: "ALL",
  activeDeviceId: null,
  draftImage: "",
  draftParts: []
};

let unsubscribers = [];

const $ = (id) => document.getElementById(id);
const escapeHtml = (str = "") =>
  String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

function isOwner() {
  return Boolean(state.shop && state.user && state.shop.ownerId === state.user.uid);
}

function formatTime(ts) {
  if (!ts || !ts.toDate) return "الآن";
  return ts.toDate().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
}

function isToday(ts) {
  if (!ts || !ts.toDate) return false;
  const d = ts.toDate();
  const now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function setAuthStatus(msg, isSuccess = false) {
  const el = $("loginStatus");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("success", isSuccess);
}

function setShopStatus(msg, isSuccess = false) {
  const el = $("shopStatus");
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("success", isSuccess);
}

function translateAuthError(code) {
  const map = {
    "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/wrong-password": "كلمة المرور غير صحيحة.",
    "auth/user-not-found": "لا يوجد حساب مسجل بهذا البريد الإلكتروني.",
    "auth/email-already-in-use": "هذا البريد الإلكتروني مسجل مسبقاً، جرّب تسجيل الدخول.",
    "auth/weak-password": "كلمة المرور ضعيفة، يجب أن تكون 6 أحرف على الأقل.",
    "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة.",
    "auth/too-many-requests": "محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة."
  };
  return map[code] || "حدث خطأ غير متوقع، حاول مرة أخرى.";
}

function stopSync() {
  unsubscribers.forEach((u) => u());
  unsubscribers = [];
}

// ==================== 1. تسجيل الدخول والمظهر ====================
function switchAuthTab(mode) {
  state.authMode = mode;
  $("tabLogin")?.classList.toggle("active", mode === "login");
  $("tabRegister")?.classList.toggle("active", mode === "register");
  if ($("registerNameGroup")) $("registerNameGroup").hidden = mode === "login";
  if ($("forgotPassBtn")) $("forgotPassBtn").hidden = mode === "register";
  if ($("emailSubmitBtn")) {
    $("emailSubmitBtn").textContent = mode === "login" ? "تسجيل الدخول" : "إنشاء حساب وإرسال رابط التحقق";
  }
  setAuthStatus("");
}

$("tabLogin")?.addEventListener("click", () => switchAuthTab("login"));
$("tabRegister")?.addEventListener("click", () => switchAuthTab("register"));

$("emailAuthForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  const name = $("authName")?.value.trim() || "";
  const submitBtn = $("emailSubmitBtn");

  submitBtn.disabled = true;
  setAuthStatus("جارٍ المعالجة...");

  try {
    if (state.authMode === "register") {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name) await updateProfile(cred.user, { displayName: name });
      await sendEmailVerification(cred.user);
      setAuthStatus("تم إنشاء الحساب وإرسال رابط التحقق إلى بريدك ✓", true);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      setAuthStatus("");
    }
  } catch (error) {
    setAuthStatus(translateAuthError(error.code));
  } finally {
    submitBtn.disabled = false;
  }
});

$("forgotPassBtn")?.addEventListener("click", async () => {
  const email = $("authEmail").value.trim();
  if (!email) return setAuthStatus("اكتب بريدك الإلكتروني في الخانة أولاً لإرسال رابط استعادة كلمة المرور.");
  try {
    await sendPasswordResetEmail(auth, email);
    setAuthStatus("تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني ✓", true);
  } catch (error) {
    setAuthStatus(translateAuthError(error.code));
  }
});

$("loginBtn")?.addEventListener("click", async () => {
  setAuthStatus("جارٍ الاتصال بحساب Google...");
  try {
    await signInWithPopup(auth, googleProvider);
    setAuthStatus("");
  } catch (error) {
    setAuthStatus(translateAuthError(error.code));
  }
});

$("checkVerifyBtn")?.addEventListener("click", async () => {
  if (!auth.currentUser) return;
  setAuthStatus("جارٍ التحقق من حالة التفعيل...");
  await auth.currentUser.reload();
  if (auth.currentUser.emailVerified) {
    setAuthStatus("");
    await routeSignedInUser(auth.currentUser);
  } else {
    setAuthStatus("لم يتم التفعيل بعد. افتح بريدك (وتأكد من مجلد Spam) واضغط الرابط.");
  }
});

$("resendVerifyBtn")?.addEventListener("click", async () => {
  if (!auth.currentUser) return;
  try {
    await sendEmailVerification(auth.currentUser);
    setAuthStatus("تمت إعادة إرسال رابط التحقق إلى بريدك ✓", true);
  } catch (error) {
    setAuthStatus(translateAuthError(error.code));
  }
});

const handleLogout = async () => {
  stopSync();
  state.shopId = null;
  state.shop = null;
  await signOut(auth);
};

$("logoutBtn")?.addEventListener("click", handleLogout);
$("settingsLogoutBtn")?.addEventListener("click", handleLogout);
$("verifyLogoutBtn")?.addEventListener("click", handleLogout);
$("shopLogoutBtn")?.addEventListener("click", handleLogout);

const savedTheme = localStorage.getItem("ram_theme") || "dark";
document.documentElement.setAttribute("data-theme", savedTheme);
if ($("themeToggle")) $("themeToggle").textContent = savedTheme === "dark" ? "☀️" : "🌙";

$("themeToggle")?.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("ram_theme", next);
  $("themeToggle").textContent = next === "dark" ? "☀️" : "🌙";
});

// ==================== 2. بوابة المحل (إنشاء / انضمام) ====================
function showShopGateway(msg = "") {
  stopSync();
  state.shopId = null;
  state.shop = null;
  $("authScreen").hidden = true;
  $("app").hidden = true;
  $("shopScreen").hidden = false;
  setShopStatus(msg);
}

$("tabCreateShop")?.addEventListener("click", () => {
  $("tabCreateShop").classList.add("active");
  $("tabJoinShop").classList.remove("active");
  $("createShopForm").hidden = false;
  $("joinShopForm").hidden = true;
  setShopStatus("");
});

$("tabJoinShop")?.addEventListener("click", () => {
  $("tabJoinShop").classList.add("active");
  $("tabCreateShop").classList.remove("active");
  $("joinShopForm").hidden = false;
  $("createShopForm").hidden = true;
  setShopStatus("");
});

$("createShopForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("newShopName").value.trim();
  if (!name) return;
  const btn = $("createShopBtn");
  btn.disabled = true;
  setShopStatus("جارٍ إنشاء مساحة المحل...");

  try {
    const shop = await createShop(name, state.user);
    $("newShopName").value = "";
    enterShopApp(state.user, shop.id);
  } catch (err) {
    setShopStatus("تعذر إنشاء المحل: " + err.message);
  } finally {
    btn.disabled = false;
  }
});

$("joinShopForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("joinShopCode").value.trim();
  if (!code) return;
  const btn = $("joinShopBtn");
  btn.disabled = true;
  setShopStatus("جارٍ التحقق من كود الدعوة...");

  try {
    const shop = await joinShop(code, state.user);
    $("joinShopCode").value = "";
    enterShopApp(state.user, shop.id);
  } catch (err) {
    setShopStatus(err.message || "تعذر الانضمام للمحل.");
  } finally {
    btn.disabled = false;
  }
});

async function routeSignedInUser(user) {
  try {
    const profile = await getUserShopProfile(user.uid);
    if (profile && profile.shopId) {
      enterShopApp(user, profile.shopId);
    } else {
      showShopGateway();
    }
  } catch (err) {
    showShopGateway("تعذر تحميل بيانات المحل: " + err.message);
  }
}

function enterShopApp(user, shopId) {
  state.shopId = shopId;
  $("authScreen").hidden = true;
  $("shopScreen").hidden = true;
  $("app").hidden = false;
  $("welcomeUser").textContent = `مرحباً ${user.displayName || "بك"} في`;
  $("userEmailLabel").textContent = `الحساب النشط: ${user.email}`;
  startRealtimeSync(shopId);
}

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  if (!user) {
    stopSync();
    $("authScreen").hidden = false;
    $("shopScreen").hidden = true;
    if ($("authFormContainer")) $("authFormContainer").hidden = false;
    if ($("verifyEmailBox")) $("verifyEmailBox").hidden = true;
    $("app").hidden = true;
    return;
  }

  if (!user.emailVerified) {
    stopSync();
    $("authScreen").hidden = false;
    $("shopScreen").hidden = true;
    if ($("authFormContainer")) $("authFormContainer").hidden = true;
    if ($("verifyEmailBox")) $("verifyEmailBox").hidden = false;
    if ($("verifyEmailAddr")) $("verifyEmailAddr").textContent = user.email;
    $("app").hidden = true;
    return;
  }

  await routeSignedInUser(user);
});

// ==================== 3. المزامنة اللحظية المعزولة للمحل ====================
function startRealtimeSync(shopId) {
  stopSync();
  unsubscribers = [
    listenToShop(shopId, (shop) => {
      if (!shop || !(shop.memberIds || []).includes(state.user.uid)) {
        showShopGateway("تمت إزالتك من هذا المحل أو لم يعد موجوداً. يمكنك الانضمام لمحل آخر.");
        return;
      }
      state.shop = shop;
      renderShopHeaderAndTeam();
    }),
    listenToDevices(shopId, (devices) => {
      state.devices = devices;
      renderAll();
      if (state.activeDeviceId) openDeviceModal(state.activeDeviceId);
    }),
    listenToCustomParts(shopId, (parts) => {
      state.customParts = parts;
      if (state.currentPage === "add-phone") renderDraftParts();
    }),
    listenToLogs(shopId, (logs) => {
      state.logs = logs;
      renderDashboard();
      renderSalesPage();
    })
  ];
}

function renderShopHeaderAndTeam() {
  if (!state.shop) return;
  const shopName = state.shop.name || "محل الصيانة";
  $("shopNameSubtitle").textContent = shopName;
  $("welcomeShopTitle").textContent = shopName;
  $("settingsShopName").textContent = `🏪 ${shopName}`;
  $("settingsShopCode").textContent = state.shop.code || state.shopId;
  $("settingsUserRole").textContent = isOwner() ? "مدير المحل" : "عضو فريق";

  const membersObj = state.shop.members || {};
  const entries = Object.entries(membersObj);
  $("teamCountBadge").textContent = `${entries.length} عضو`;

  $("teamMembersList").innerHTML = entries
    .map(([uid, m]) => {
      const roleLabel = uid === state.shop.ownerId ? "👑 مدير" : "🔧 فني";
      const canKick = isOwner() && uid !== state.user.uid;
      return `
        <div class="member-row">
          <div class="member-info">
            <strong>${escapeHtml(m.name || "عضو")} (${roleLabel})</strong>
            <small>${escapeHtml(m.email || "")}</small>
          </div>
          ${canKick ? `<button type="button" class="btn-danger btn-xs" data-kick-uid="${uid}">طرد</button>` : ""}
        </div>`;
    })
    .join("");
}

$("copyInviteCodeBtn")?.addEventListener("click", async () => {
  const code = state.shop?.code || state.shopId;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    alert(`تم نسخ كود الدعوة: ${code}\nأرسله لزملائك لينضموا لمخزون المحل.`);
  } catch {
    prompt("انسخ كود الدعوة التالي:", code);
  }
});

$("teamMembersList")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-kick-uid]");
  if (!btn || !isOwner()) return;
  const targetUid = btn.dataset.kickUid;
  if (confirm("هل أنت متأكد من إزالة هذا العضو من المحل؟")) {
    await removeShopMember(state.shopId, targetUid);
  }
});

$("leaveShopBtn")?.addEventListener("click", async () => {
  if (!confirm("هل تريد مغادرة المحل الحالي للانضمام إلى محل آخر أو إنشاء محل جديد؟")) return;
  await leaveCurrentShop(state.user.uid);
  showShopGateway();
});

// ==================== 4. التنقل بين الصفحات ====================
function navigateTo(page) {
  state.currentPage = page;
  document.querySelectorAll(".page-view").forEach((v) => (v.hidden = true));
  const target = $(`page-${page}`);
  if (target) target.hidden = false;

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === page);
  });

  if (page === "add-phone") initAddPhoneForm();
  if (page === "search") renderSearchResults();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", (e) => {
  const navTarget = e.target.closest("[data-page]");
  if (navTarget) navigateTo(navTarget.dataset.page);
});

// ==================== 5. لوحة التحكم ====================
function renderAll() {
  renderDashboard();
  renderPhonesList();
  renderPartsPage();
  renderBoxesPage();
  if (state.currentPage === "search") renderSearchResults();
}

function renderDashboard() {
  let availableParts = 0;
  const boxes = new Set();

  state.devices.forEach((dev) => {
    const prefix = (dev.boxCode || "").split("-")[0];
    if (prefix) boxes.add(prefix);
    (dev.parts || []).forEach((p) => {
      if (p.status === "available") availableParts++;
    });
  });

  const todaySales = state.logs.filter((l) => l.type === "sale" && isToday(l.createdAt)).length;

  $("totalPhones").textContent = state.devices.length;
  $("totalParts").textContent = availableParts;
  $("todaySales").textContent = todaySales;
  $("totalBoxes").textContent = boxes.size;

  const recentEl = $("recentActivity");
  if (!state.logs.length) {
    recentEl.innerHTML = `<div class="empty-state"><span>📋</span><p>لا توجد حركات مسجلة حتى الآن.</p></div>`;
    return;
  }

  recentEl.innerHTML = state.logs
    .slice(0, 6)
    .map(
      (l) => `
      <div class="log-item">
        <span>${escapeHtml(l.message)}${l.price ? ` (${l.price})` : ""}</span>
        <span class="log-time">${formatTime(l.createdAt)}</span>
      </div>`
    )
    .join("");
}

// ==================== 6. إضافة هاتف جديد ====================
function getAllCatalogParts() {
  return [...DEFAULT_PARTS, ...state.customParts];
}

function initAddPhoneForm() {
  $("addPhoneForm").reset();
  state.draftImage = "";
  $("imgPreviewWrap").hidden = true;
  $("imgFetchStatus").textContent = "";
  $("boxPrefix").value = "B1";
  $("boxCode").value = generateNextBoxCode("B1", state.devices);

  state.draftParts = getAllCatalogParts().map((p) => ({
    id: p.id,
    name: p.name,
    icon: p.icon || "🔩",
    status: "available",
    quality: "original"
  }));
  renderDraftParts();
}

$("boxPrefix")?.addEventListener("input", (e) => {
  $("boxCode").value = generateNextBoxCode(e.target.value, state.devices);
});

$("autoFetchImgBtn")?.addEventListener("click", async () => {
  const model = $("phoneModel").value.trim();
  if (!model) return alert("اكتب اسم الهاتف أولاً");
  $("imgFetchStatus").textContent = "جارٍ البحث عن صورة الهاتف...";
  const url = await fetchPhoneImage(model);
  if (url) {
    setDraftImage(url);
    $("imgFetchStatus").textContent = "تم جلب الصورة بنجاح ✓";
  } else {
    $("imgFetchStatus").textContent = "لم تتوفر صورة تلقائية، استخدم زر بحث جوجل أو الكاميرا.";
  }
});

$("googleImgBtn")?.addEventListener("click", () => {
  const model = $("phoneModel").value.trim();
  if (!model) return alert("اكتب اسم الهاتف أولاً");
  window.open(`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(model + " phone")}`, "_blank");
});

$("cameraInput")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  $("imgFetchStatus").textContent = "جارٍ ضغط الصورة...";
  const compressed = await compressImageFile(file);
  setDraftImage(compressed);
  $("imgFetchStatus").textContent = "تم تجهيز الصورة المضغوطة ✓";
});

$("removeImgBtn")?.addEventListener("click", () => {
  state.draftImage = "";
  $("imgPreviewWrap").hidden = true;
  $("cameraInput").value = "";
});

function setDraftImage(src) {
  state.draftImage = src;
  $("phoneImgPreview").src = src;
  $("imgPreviewWrap").hidden = false;
}

function renderDraftParts() {
  $("draftPartsGrid").innerHTML = state.draftParts
    .map(
      (p, idx) => `
      <div class="part-card">
        <div class="part-card-top">
          <span class="part-name">${escapeHtml(p.icon)} ${escapeHtml(p.name)}</span>
          <select class="part-quality-select" data-draft-quality="${idx}">
            ${Object.entries(PART_QUALITIES)
              .map(([k, v]) => `<option value="${k}" ${p.quality === k ? "selected" : ""}>${v}</option>`)
              .join("")}
          </select>
        </div>
        <div class="status-pills">
          ${Object.entries(PART_STATUSES)
            .map(
              ([k, info]) => `
              <button type="button" class="status-pill ${p.status === k ? "active" : ""}" data-draft-status="${idx}" data-status="${k}">
                ${info.label}
              </button>`
            )
            .join("")}
        </div>
      </div>`
    )
    .join("");
}

$("draftPartsGrid")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-draft-status]");
  if (!btn) return;
  state.draftParts[Number(btn.dataset.draftStatus)].status = btn.dataset.status;
  renderDraftParts();
});

$("draftPartsGrid")?.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-draft-quality]");
  if (!sel) return;
  state.draftParts[Number(sel.dataset.draftQuality)].quality = sel.value;
});

$("addCustomPartBtn")?.addEventListener("click", async () => {
  const name = prompt("اكتب اسم القطعة الجديدة (مثلاً: قلم S-Pen أو فلاتة لاسلكي):");
  if (!name || !name.trim()) return;
  const saveGlobal = confirm("هل تريد حفظ هذه القطعة في القائمة العامة للمحل لتظهر في كل الهواتف القادمة؟");

  state.draftParts.push({
    id: "custom_" + Date.now(),
    name: name.trim(),
    icon: "🔩",
    status: "available",
    quality: "original"
  });
  renderDraftParts();

  if (saveGlobal) await addGlobalPart(state.shopId, name.trim(), "🔩");
});

$("addPhoneForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("savePhoneBtn");
  btn.disabled = true;
  btn.textContent = "جارٍ الحفظ...";

  try {
    await addDevice(
      state.shopId,
      {
        model: $("phoneModel").value.trim(),
        boxCode: $("boxCode").value.trim().toUpperCase(),
        notes: $("phoneNotes").value.trim(),
        image: state.draftImage,
        parts: state.draftParts
      },
      state.user
    );
    navigateTo("phones");
  } catch (err) {
    alert("حدث خطأ أثناء الحفظ: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "💾 حفظ الهاتف في المخزون";
  }
});

// ==================== 7. قائمة الهواتف والتفاصيل والبيع ====================
function buildDeviceCardHtml(dev) {
  const availCount = (dev.parts || []).filter((p) => p.status === "available").length;
  const thumb = dev.image ? `<img src="${escapeHtml(dev.image)}" alt="">` : "📱";
  return `
    <article class="device-card" data-open-device="${dev.id}">
      <div class="device-thumb">${thumb}</div>
      <div class="device-info">
        <div class="device-title-row">
          <h4>${escapeHtml(dev.model)}</h4>
          <span class="box-badge">${escapeHtml(dev.boxCode)}</span>
        </div>
        <p class="device-meta">🟢 ${availCount} قطعة سليمة متوفرة ${dev.notes ? `• ${escapeHtml(dev.notes)}` : ""}</p>
      </div>
    </article>`;
}

function renderPhonesList() {
  const list = $("phonesList");
  if (!state.devices.length) {
    list.innerHTML = `<div class="empty-state"><span>📱</span><p>لا توجد هواتف مضافة بعد. اضغط "+ إضافة هاتف" للبدء.</p></div>`;
    return;
  }
  list.innerHTML = state.devices.map(buildDeviceCardHtml).join("");
}

document.addEventListener("click", (e) => {
  const card = e.target.closest("[data-open-device]");
  if (card) openDeviceModal(card.dataset.openDevice);
});

function openDeviceModal(deviceId) {
  const dev = state.devices.find((d) => d.id === deviceId);
  if (!dev) return closeDeviceModal();
  state.activeDeviceId = deviceId;

  $("modalDeviceTitle").textContent = `${dev.model} (${dev.boxCode})`;
  $("modalDeviceBody").innerHTML = `
    ${dev.image ? `<div class="img-preview-wrap"><img src="${escapeHtml(dev.image)}" alt=""><div><strong>${escapeHtml(dev.model)}</strong><p class="helper-text">${escapeHtml(dev.notes || "بدون ملاحظات")}</p></div></div>` : ""}
    <div class="parts-editor-grid">
      ${(dev.parts || [])
        .map(
          (p, idx) => `
          <div class="part-card">
            <div class="part-card-top">
              <span class="part-name">${escapeHtml(p.icon ? p.icon : "🔩")} ${escapeHtml(p.name)}</span>
              <span class="helper-text">${PART_QUALITIES[p.quality] || ""}</span>
            </div>
            <div class="status-pills">
              ${Object.entries(PART_STATUSES)
                .map(
                  ([k, info]) => `
                  <button type="button" class="status-pill ${p.status === k ? "active" : ""}" data-update-part="${idx}" data-status="${k}">
                    ${info.label}
                  </button>`
                )
                .join("")}
            </div>
          </div>`
        )
        .join("")}
    </div>
    ${isOwner() ? `<button id="deleteDeviceBtn" class="btn-danger" style="width:100%;">🗑️ حذف هذا الهاتف نهائياً (للمدير فقط)</button>` : ""}
  `;

  $("deviceModal").hidden = false;
}

function closeDeviceModal() {
  state.activeDeviceId = null;
  $("deviceModal").hidden = true;
}

$("closeModalBtn")?.addEventListener("click", closeDeviceModal);
$("deviceModal")?.addEventListener("click", async (e) => {
  if (e.target === $("deviceModal")) return closeDeviceModal();

  const dev = state.devices.find((d) => d.id === state.activeDeviceId);
  if (!dev) return;

  if (e.target.id === "deleteDeviceBtn" && isOwner()) {
    if (confirm(`هل أنت متأكد من حذف ${dev.model} (${dev.boxCode})؟`)) {
      await deleteDevice(state.shopId, dev, state.user);
      closeDeviceModal();
    }
    return;
  }

  const btn = e.target.closest("[data-update-part]");
  if (!btn) return;

  const idx = Number(btn.dataset.updatePart);
  const newStatus = btn.dataset.status;
  const updatedParts = dev.parts.map((p) => ({ ...p }));
  const part = updatedParts[idx];
  if (part.status === newStatus) return;

  let price = 0;
  let logType = "update_part";
  const userName = state.user?.displayName || "عضو الفريق";
  let message = `حدّث ${userName} حالة ${part.name} في ${dev.model} (${dev.boxCode}) إلى ${PART_STATUSES[newStatus].label}`;

  if (newStatus === "sold") {
    const priceInput = prompt(`تم تحديد "${part.name}" كـ مباعة.\nأدخل سعر البيع (اختياري):`, "");
    if (priceInput === null) return;
    price = Number(priceInput) || 0;
    logType = "sale";
    message = `باع ${userName} ${part.name} من ${dev.model} (${dev.boxCode})`;
  }

  part.status = newStatus;
  await updateDeviceParts(state.shopId, dev, updatedParts, { type: logType, message, partName: part.name, price }, state.user);
});

// ==================== 8. القطع + العلب + البحث + المبيعات ====================
function renderPartsPage() {
  const catalog = getAllCatalogParts();
  $("partsFilterChips").innerHTML =
    `<button class="chip ${state.selectedPartFilter === "ALL" ? "active" : ""}" data-part-chip="ALL">الكل</button>` +
    catalog
      .map(
        (p) =>
          `<button class="chip ${state.selectedPartFilter === p.name ? "active" : ""}" data-part-chip="${escapeHtml(p.name)}">${escapeHtml(p.icon)} ${escapeHtml(p.name)}</button>`
      )
      .join("");

  const results = [];
  state.devices.forEach((dev) => {
    (dev.parts || []).forEach((p) => {
      if (p.status === "available" && (state.selectedPartFilter === "ALL" || p.name === state.selectedPartFilter)) {
        results.push({ dev, part: p });
      }
    });
  });

  $("availablePartsList").innerHTML = results.length
    ? results
        .map(
          ({ dev, part }) => `
          <article class="device-card" data-open-device="${dev.id}">
            <div class="device-thumb">${escapeHtml(part.icon ? part.icon : "🔧")}</div>
            <div class="device-info">
              <div class="device-title-row">
                <h4>${escapeHtml(part.name)} — ${escapeHtml(dev.model)}</h4>
                <span class="box-badge">${escapeHtml(dev.boxCode)}</span>
              </div>
              <p class="device-meta">🟢 سليم • ${PART_QUALITIES[part.quality] || ""}</p>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state"><span>🔧</span><p>لا توجد قطع سليمة مطابقة حالياً.</p></div>`;
}

$("partsFilterChips")?.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-part-chip]");
  if (!chip) return;
  state.selectedPartFilter = chip.dataset.partChip;
  renderPartsPage();
});

function renderBoxesPage() {
  const groups = {};
  state.devices.forEach((dev) => {
    const prefix = (dev.boxCode || "غير مصنف").split("-")[0];
    if (!groups[prefix]) groups[prefix] = [];
    groups[prefix].push(dev);
  });

  const keys = Object.keys(groups).sort();
  if (!keys.length) {
    $("boxesList").innerHTML = `<div class="empty-state"><span>🗄️</span><p>لا توجد علب مسجلة بعد.</p></div>`;
    return;
  }

  $("boxesList").innerHTML = keys
    .map(
      (box) => `
      <section class="section-card">
        <div class="section-heading">
          <h3>📦 العلبة ${escapeHtml(box)}</h3>
          <span class="box-badge">${groups[box].length} جهاز</span>
        </div>
        <div class="cards-list">${groups[box].map(buildDeviceCardHtml).join("")}</div>
      </section>`
    )
    .join("");
}

function renderSearchResults() {
  const q = $("smartSearchInput").value.trim().toLowerCase();
  const onlyAvail = $("onlyAvailableCheck").checked;

  if (!q) {
    $("searchResults").innerHTML = `<div class="empty-state"><span>🔍</span><p>اكتب اسم الموديل أو القطعة (مثلاً: شاشة A52 أو B1)</p></div>`;
    return;
  }

  const tokens = q.split(/\s+/);
  const matches = [];

  state.devices.forEach((dev) => {
    const devText = `${dev.model} ${dev.boxCode} ${dev.notes || ""}`.toLowerCase();
    const matchingParts = (dev.parts || []).filter((p) => {
      if (onlyAvail && p.status !== "available") return false;
      return tokens.every((t) => `${devText} ${p.name}`.toLowerCase().includes(t));
    });

    if (matchingParts.length) {
      matches.push({ dev, parts: matchingParts });
    } else if (!onlyAvail && tokens.every((t) => devText.includes(t))) {
      matches.push({ dev, parts: [] });
    }
  });

  $("searchResults").innerHTML = matches.length
    ? matches
        .map(
          ({ dev, parts }) => `
          <article class="device-card" data-open-device="${dev.id}">
            <div class="device-thumb">${dev.image ? `<img src="${escapeHtml(dev.image)}">` : "📱"}</div>
            <div class="device-info">
              <div class="device-title-row">
                <h4>${escapeHtml(dev.model)}</h4>
                <span class="box-badge">${escapeHtml(dev.boxCode)}</span>
              </div>
              <p class="device-meta">${parts.length ? "المطابق: " + parts.map((p) => `${PART_STATUSES[p.status]?.icon || ""} ${p.name}`).join("، ") : "مطابق للموديل"}</p>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state"><span>🔍</span><p>لا توجد نتائج مطابقة لـ "${escapeHtml(q)}".</p></div>`;
}

$("smartSearchInput")?.addEventListener("input", renderSearchResults);
$("onlyAvailableCheck")?.addEventListener("change", renderSearchResults);

function renderSalesPage() {
  const sales = state.logs.filter((l) => l.type === "sale");
  const totalSum = sales.reduce((acc, s) => acc + (Number(s.price) || 0), 0);

  $("salesCountTotal").textContent = sales.length;
  $("salesSumTotal").textContent = totalSum.toLocaleString("en-US");

  $("allLogsList").innerHTML = state.logs.length
    ? state.logs
        .map(
          (l) => `
          <div class="log-item">
            <span>${escapeHtml(l.message)}${l.price ? ` — <strong>${l.price}</strong>` : ""}</span>
            <span class="log-time">${formatTime(l.createdAt)}</span>
          </div>`
        )
        .join("")
    : `<div class="empty-state"><span>💵</span><p>لا توجد عمليات مسجلة بعد.</p></div>`;
}

// ==================== 9. الإعدادات والنسخ الاحتياطي ====================
$("addGlobalPartSettingsBtn")?.addEventListener("click", async () => {
  const name = prompt("اكتب اسم القطعة الجديدة لإضافتها لقائمة المحل:");
  if (!name || !name.trim()) return;
  await addGlobalPart(state.shopId, name.trim(), "🔩");
  alert("تمت إضافة القطعة للقائمة العامة بنجاح ✓");
});

$("exportJsonBtn")?.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ shop: state.shop, devices: state.devices, logs: state.logs }, null, 2)], { type: "application/json" });
  downloadFile(blob, `RAM-${state.shopId}-${new Date().toISOString().slice(0, 10)}.json`);
});

$("exportCsvBtn")?.addEventListener("click", () => {
  const rows = [["الكود", "الموديل", "القطعة", "الحالة", "الجودة", "الملاحظات"]];
  state.devices.forEach((dev) => {
    (dev.parts || []).forEach((p) => {
      rows.push([dev.boxCode, dev.model, p.name, PART_STATUSES[p.status]?.label || p.status, PART_QUALITIES[p.quality] || "", dev.notes || ""]);
    });
  });
  const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  downloadFile(new Blob([csv], { type: "text/csv;charset=utf-8;" }), `RAM-${state.shopId}-${new Date().toISOString().slice(0, 10)}.csv`);
});

function downloadFile(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ==================== 10. تشغيل PWA وتثبيت التطبيق ====================
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => console.error("SW error:", err));
  });
}

let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;

  if (!$("installPwaBtn")) {
    const btn = document.createElement("button");
    btn.id = "installPwaBtn";
    btn.className = "login-btn";
    btn.textContent = "📲 تثبيت تطبيق RAM على الهاتف";
    btn.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") btn.remove();
      deferredPrompt = null;
    });
    const settingsCard = document.querySelector("#page-settings .section-card:last-of-type");
    if (settingsCard) settingsCard.prepend(btn);
  }
});
