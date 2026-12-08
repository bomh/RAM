import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// الاستماع اللحظي للهواتف (يتحدث تلقائياً عند الأربعة)
export function listenToDevices(callback) {
  const q = query(collection(db, "devices"), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snapshot) => {
    const devices = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(devices);
  });
}

// الاستماع اللحظي لقائمة القطع المخصصة للمحل
export function listenToCustomParts(callback) {
  const q = query(collection(db, "parts_catalog"), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snapshot) => {
    const parts = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(parts);
  });
}

// الاستماع اللحظي لسجل الحركات والمبيعات
export function listenToLogs(callback) {
  const q = query(collection(db, "logs"), orderBy("createdAt", "desc"), limit(50));
  return onSnapshot(q, (snapshot) => {
    const logs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(logs);
  });
}

// إضافة هاتف جديد + تسجيل الحركة
export async function addDevice(deviceData, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  const docRef = await addDoc(collection(db, "devices"), {
    ...deviceData,
    createdBy: userName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await addLog({
    type: "add_device",
    message: `أضاف ${userName} جهاز ${deviceData.model} (${deviceData.boxCode})`,
    deviceModel: deviceData.model,
    boxCode: deviceData.boxCode,
    userName
  });

  return docRef.id;
}

// تحديث حالة قطعة (أو تسجيل بيعها) مع تحديث فوري للجميع
export async function updateDeviceParts(device, updatedParts, logInfo, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  await updateDoc(doc(db, "devices", device.id), {
    parts: updatedParts,
    updatedAt: serverTimestamp()
  });

  if (logInfo) {
    await addLog({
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

// حذف جهاز
export async function deleteDevice(device, user) {
  const userName = user?.displayName || user?.email || "عضو الفريق";
  await deleteDoc(doc(db, "devices", device.id));

  await addLog({
    type: "delete_device",
    message: `حذف ${userName} جهاز ${device.model} (${device.boxCode})`,
    deviceModel: device.model,
    boxCode: device.boxCode,
    userName
  });
}

// إضافة قطعة جديدة للقائمة العامة للمحل
export async function addGlobalPart(name, icon = "🔩") {
  await addDoc(collection(db, "parts_catalog"), {
    name: name.trim(),
    icon: icon.trim() || "🔩",
    createdAt: serverTimestamp()
  });
}

// إضافة سجل حركة
export async function addLog(logData) {
  await addDoc(collection(db, "logs"), {
    ...logData,
    createdAt: serverTimestamp()
  });
}
