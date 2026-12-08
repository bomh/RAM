// القائمة الأساسية لقطع الغيار (بدون آي سيهات)
export const DEFAULT_PARTS = [
  { id: "screen", name: "الشاشة", icon: "📱" },
  { id: "motherboard", name: "البوردة", icon: "🟩" },
  { id: "battery", name: "البطارية", icon: "🔋" },
  { id: "charging_flex", name: "فلاتة الشحن", icon: "🔌" },
  { id: "rear_camera", name: "الكاميرا الخلفية", icon: "📷" },
  { id: "front_camera", name: "الكاميرا الأمامية", icon: "🤳" },
  { id: "earpiece", name: "سماعة الأذن", icon: "🎧" },
  { id: "loudspeaker", name: "الجرس (السماعة)", icon: "🔊" },
  { id: "sim_tray", name: "بيت الشريحة", icon: "💳" },
  { id: "frame", name: "الشاسيه", icon: "🧱" },
  { id: "back_cover", name: "الغطاء الخلفي", icon: "🛡️" },
  { id: "buttons_flex", name: "أزرار الباور والصوت", icon: "🎚️" },
  { id: "fingerprint", name: "البصمة", icon: "👆" },
  { id: "antenna", name: "فلاتة الشبكة", icon: "📡" }
];

// حالات القطعة
export const PART_STATUSES = {
  available: { label: "سليم", color: "#10b981", icon: "🟢" },
  damaged: { label: "تالف", color: "#f59e0b", icon: "🟠" },
  missing: { label: "مفقود", color: "#64748b", icon: "⚪" },
  sold: { label: "تم بيعه", color: "#ef4444", icon: "🔴" }
};

// جودة القطعة
export const PART_QUALITIES = {
  original: "وكالة",
  copy: "تجاري",
  untested: "غير مفحوص"
};

// توليد الكود التلقائي التالي للعلبة (مثلاً B1 -> B1-01 ثم B1-02)
export function generateNextBoxCode(boxInput, existingDevices = []) {
  const cleanBox = (boxInput || "B1").trim().toUpperCase().replace(/\s+/g, "");
  let maxNum = 0;

  existingDevices.forEach((dev) => {
    const code = (dev.boxCode || "").toUpperCase();
    if (code.startsWith(cleanBox + "-")) {
      const numPart = parseInt(code.split("-")[1], 10);
      if (!isNaN(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  });

  const nextNum = String(maxNum + 1).padStart(2, "0");
  return `${cleanBox}-${nextNum}`;
}

// جلب صورة الهاتف تلقائياً من ويكيبيديا (مجاني وبدون مفتاح)
export async function fetchPhoneImage(modelName) {
  if (!modelName || modelName.trim().length < 2) return null;
  const searchQuery = encodeURIComponent(`${modelName.trim()} smartphone`);
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${searchQuery}&gsrlimit=3&prop=pageimages&pithumbsize=400&format=json&origin=*`;

  try {
    const response = await fetch(url);
    const data = await response.json();
    if (!data.query || !data.query.pages) return null;

    const pages = Object.values(data.query.pages);
    const pageWithImg = pages.find((p) => p.thumbnail && p.thumbnail.source);
    return pageWithImg ? pageWithImg.thumbnail.source : null;
  } catch (err) {
    console.error("Image fetch error:", err);
    return null;
  }
}

// ضغط الصورة الملتقطة بالكاميرا لتصبح أقل من 50 كيلوبايت قبل حفظها
export function compressImageFile(file, maxWidth = 420, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxWidth / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
