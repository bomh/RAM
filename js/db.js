import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  deleteField
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// توليد كود دعوة فريد وواضح للمحل (مثل RAM-7K4M9)
function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `RAM-${code}`;
}

// جلب بيانات المحل المرتبط بحساب المستخدم
export async function getUserShopProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
}

// إنشاء محل جديد وتعيين المنشئ كمدير (Owner)
export async function createShop(shopName, user) {
  const cleanName = shopName.trim();
  const userName = user.displayName || user.email.split("@")[0];

  let shopCode = generateInviteCode();
  let existing = await getDoc(doc(db, "shops", shopCode));
  while (existing.exists()) {
    shopCode = generateInviteCode();
    existing = await getDoc(doc(db, "shops", shopCode));
  }

  const shopData = {
    name: cleanName,
    code: shopCode,
    ownerId: user.uid,
    memberIds: [user.uid],
    members: {
      [user.uid]: {
        name: userName,
        email: user.email,
        role: "owner"
      }
    },
    createdAt: serverTimestamp()
  };

  await setDoc(doc(db, "shops", shopCode), shopData);
  await setDoc(doc(db, "users", user.uid), {
    shopId: shopCode,
    role: "owner",
    name: userName,
    email: user.email,
    updatedAt: serverTimestamp()
  });

  return { id: shopCode, ...shopData };
}

// الانضمام لمحل موجود باستخدام كود الدعوة
export async function joinShop(rawCode, user) {
  const code = rawCode.trim().toUpperCase();
  const shopRef = doc(db, "shops", code);
  const snap = await getDoc(shopRef);

  if (!snap.exists()) {
    throw new Error("كود الدعوة غير صحيح أو غير موجود. تأكد منه وحاول مرة أخرى.");
  }

  const shopData = snap.data();
  const userName = user.displayName || user.email.split("@")[0];
  const role = shopData.ownerId === user.uid ? "owner" : "member";

  await updateDoc(shopRef, {
    memberIds: arrayUnion(user.uid),
    [`members.${user.uid}`]: {
      name: userName,
      email: user.email,
      role
    }
  });

  await setDoc(doc(db, "users", user.uid), {
    shopId: code,
    role,
    name: userName,
    email: user.email,
    updatedAt: serverTimestamp()
  });

  return { id: code, ...shopData };
}

// الاستماع اللحظي لبيانات المحل وأعضاء الفريق
export function listenToShop(shopId, callback) {
  return onSnapshot(doc(db, "shops", shopId), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  });
}

// طرد عضو من المحل (للمدير فقط)
export async function removeShopMember(shopId, targetUid) {
  await updateDoc(doc(db, "shops", shopId), {
    memberIds: arrayRemove(targetUid),
    [`members.${targetUid}`]: deleteField()
  });
}

// مغادرة المحل الحالي للانتقال لمحل آخر
export async function leaveCurrentShop(uid) {
  await updateDoc(doc(db, "users", uid), {
    shopId: null,
    role: null,
    updatedAt: serverTimestamp()
  });
}

// ==================== بيانات المخزون المعزولة لكل محل ====================

export function listenToDevices(shopId, callback) {
  const q = query(collection(db, "shops", shopId, "devices"), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export function listenToCustomParts(shopId, callback) {
  const q = query(collection(db, "shops", shopId, "parts_catalog"), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export function listenToLogs(shopId, callback) {
  const q = query(collection(db, "shops", shopId, "logs"), orderBy("createdAt", "desc"), limit(50));
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function addDevice(shopId, deviceData, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  const docRef = await addDoc(collection(db, "shops", shopId, "devices"), {
    ...deviceData,
    createdBy: userName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await addLog(shopId, {
    type: "add_device",
    message: `أضاف ${userName} جهاز ${deviceData.model} (${deviceData.boxCode})`,
    deviceModel: deviceData.model,
    boxCode: deviceData.boxCode,
    userName
  });

  return docRef.id;
}

export async function updateDeviceParts(shopId, device, updatedParts, logInfo, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  await updateDoc(doc(db, "shops", shopId, "devices", device.id), {
    parts: updatedParts,
    updatedAt: serverTimestamp()
  });

  if (logInfo) {
    await addLog(shopId, {
      type: logInfo.type || "update_part",
      message: logInfo.message,
      deviceModel: device.model,
      boxCode: device.boxCode,
      partName: logInfo.partName || "",
      price: Number(logInfo.price) || 0,
      userName
    });
  }
}

export async function deleteDevice(shopId, device, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  await deleteDoc(doc(db, "shops", shopId, "devices", device.id));

  await addLog(shopId, {
    type: "delete_device",
    message: `حذف ${userName} جهاز ${device.model} (${device.boxCode})`,
    deviceModel: device.model,
    boxCode: device.boxCode,
    userName
  });
}

export async function addGlobalPart(shopId, name, icon = "🔩") {
  await addDoc(collection(db, "shops", shopId, "parts_catalog"), {
    name: name.trim(),
    icon: icon.trim() || "🔩",
    createdAt: serverTimestamp()
  });
}

export async function addLog(shopId, logData) {
  await addDoc(collection(db, "shops", shopId, "logs"), {
    ...logData,
    createdAt: serverTimestamp()
  });
}
