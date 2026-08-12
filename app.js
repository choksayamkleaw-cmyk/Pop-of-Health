const STORAGE_KEY = "pop-of-health-v3";
const LEGACY_KEY = "health2026_v2";
const today = new Date();
const dayKey = localDateKey(today);
const $ = (id) => document.getElementById(id);

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) return JSON.parse(current);
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const migrated = JSON.parse(legacy);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (error) {
    console.warn("Unable to read saved health data", error);
  }
  return {};
}

let state = readState();
state.days ??= {};
state.days[dayKey] ??= {};
state.med ??= {};
const day = state.days[dayKey];

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    toast("บันทึกไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บของเบราว์เซอร์");
    console.error(error);
  }
}

$("date").textContent = today.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
$("healthDate").textContent = today.toLocaleDateString("th-TH", { day: "numeric", month: "short" });

const weeklyPlan = [
  "Full Body และเดินเบา 15 นาที",
  "พัก หรือเดินเบาสบาย ๆ",
  "เดินเร็ว 2.5–3 กิโลเมตร",
  "พัก หรือเดินเบาสบาย ๆ",
  "Full Body และเดินเบา 15 นาที",
  "พักและยืดเหยียดเบา ๆ",
  "เดินเพิ่มระยะอย่างค่อยเป็นค่อยไป",
];
const plan = weeklyPlan[today.getDay()];
$("plan").textContent = plan;
$("trainingText").textContent = plan;

const dailyChecks = [
  ["food", "🥗", "อาหารตามแผน", "เลือกมื้อที่สมดุลและพอดี"],
  ["protein", "🥩", "โปรตีน 100–120 กรัม", "กระจายโปรตีนในแต่ละมื้อ"],
  ["veg", "🥬", "ผัก 2–3 กำมือ", "เพิ่มใยอาหารให้แต่ละวัน"],
  ["sugar", "🥤", "ไม่มีน้ำหวาน", "เลือกน้ำเปล่าเป็นหลัก"],
  ["water", "💧", "ดื่มน้ำเพียงพอ", "สังเกตสีปัสสาวะและความกระหาย"],
  ["exercise", "🏃", "ทำตามแผนวันนี้", "ปรับความหนักตามสภาพร่างกาย"],
  ["breaks", "🪑", "ลุกจากโต๊ะทุก 45–60 นาที", "ขยับตัวสั้น ๆ ระหว่างวัน"],
  ["cpap", "😴", "ใช้ CPAP ตลอดช่วงนอน", "ตรวจหน้ากากให้กระชับพอดี"],
  ["bed", "🌙", "เข้านอน 21:30–22:00", "เตรียมตัวก่อนนอนให้สม่ำเสมอ"],
];

function renderDailyChecks() {
  $("checks").innerHTML = dailyChecks.map(([key, icon, title, detail]) => `
    <label class="check">
      <input type="checkbox" data-check="${key}" ${day[key] ? "checked" : ""}>
      <span><b>${icon} ${title}</b><small>${detail}</small></span>
    </label>`).join("");

  document.querySelectorAll("[data-check]").forEach((input) => {
    input.addEventListener("change", () => {
      day[input.dataset.check] = input.checked;
      saveState();
      updateScore();
    });
  });
  updateScore();
}

function updateScore() {
  const completed = dailyChecks.filter(([key]) => day[key]).length;
  const score = Math.round((completed / dailyChecks.length) * 100);
  $("pct").textContent = score;
  $("checkCount").textContent = `${completed}/${dailyChecks.length}`;
  $("heroTitle").textContent = score === 100 ? "ดูแลตัวเองครบแล้ว เยี่ยมมาก" : score >= 60 ? "วันนี้ไปได้ดีเลย" : "มาเช็กอินสุขภาพกัน";
}

const fieldIds = ["weight", "waist", "glucose", "a1c", "cpapHours", "residual", "leak", "sleepHours", "walkKm", "pace", "hr", "rpe"];
fieldIds.forEach((id) => { if (day[id] !== undefined && day[id] !== "") $(id).value = day[id]; });

function updateSummary() {
  const latest = latestValues();
  $("weightNow").textContent = latest.weight ?? "—";
  $("cpapNow").textContent = latest.cpapHours ?? "—";
  $("ahiNow").textContent = latest.residual ?? "—";
  $("walkNow").textContent = latest.walkKm ?? "—";
  const distance = Number(latest.walkKm || 0);
  $("fiveKbar").style.width = `${Math.min(100, (distance / 5) * 100)}%`;
}

function latestValues() {
  const result = {};
  Object.keys(state.days).sort().reverse().forEach((date) => {
    fieldIds.forEach((key) => {
      if (result[key] === undefined && state.days[date][key] !== undefined && state.days[date][key] !== "") result[key] = state.days[date][key];
    });
  });
  return result;
}

function captureFields(ids) {
  ids.forEach((id) => {
    const value = $(id).value.trim();
    if (value === "") delete day[id]; else day[id] = value;
  });
  saveState();
  updateSummary();
}

$("healthForm").addEventListener("submit", (event) => {
  event.preventDefault();
  captureFields(["weight", "waist", "glucose", "a1c"]);
  drawWeightChart();
  toast("บันทึกข้อมูลสุขภาพแล้ว");
});

$("sleepForm").addEventListener("submit", (event) => {
  event.preventDefault();
  captureFields(["cpapHours", "residual", "leak", "sleepHours"]);
  toast("บันทึกข้อมูลการนอนแล้ว");
});

$("walkForm").addEventListener("submit", (event) => {
  event.preventDefault();
  captureFields(["walkKm", "pace", "hr", "rpe"]);
  toast("บันทึกการเดินแล้ว");
});

const baselineMetrics = [
  ["น้ำหนักตั้งต้น", "85 กก.", "เป้าหมาย 81–82"], ["Fasting glucose", "108", "ติดตามตามนัด"],
  ["HbA1c", "ยังไม่บันทึก", "รอตรวจ"], ["Triglyceride", "199", "ติดตาม"],
  ["HDL", "57", "บันทึกตั้งต้น"], ["LDL", "140", "ติดตาม"],
  ["AST", "57", "ติดตาม"], ["ALT", "104", "ติดตาม"],
  ["Uric acid", "8.4", "ติดตาม"], ["Creatinine", "0.87", "บันทึกตั้งต้น"],
  ["eGFR", "110", "บันทึกตั้งต้น"], ["Platelet", "228,000", "ยืนยันจากใบตรวจ"],
  ["Urine bilirubin", "+1", "ติดตาม"], ["Hepatitis", "Non-reactive", "บันทึกตั้งต้น"],
];
$("metrics").innerHTML = baselineMetrics.map(([name, value, note]) => `<div class="metric"><small>${name}</small><b>${value}</b><em>${note}</em></div>`).join("");

const medicalItems = ["ตรวจ HbA1c", "ติดตาม AST / ALT / GGT / ALP / Bilirubin", "ติดตาม Lipid profile", "ติดตาม Uric acid", "สอบถามเรื่อง Ultrasound ตับ/ช่องท้อง", "ทบทวนข้อมูล CPAP และ Residual AHI"];
$("medical").innerHTML = medicalItems.map((item, index) => `<label class="check"><input type="checkbox" data-medical="${index}" ${state.med[index] ? "checked" : ""}><span><b>${item}</b></span></label>`).join("");
document.querySelectorAll("[data-medical]").forEach((input) => input.addEventListener("change", () => { state.med[input.dataset.medical] = input.checked; saveState(); }));

const sleepItems = [["mask", "ตรวจหน้ากากและสาย CPAP"], ["screen", "พักจากหน้าจอก่อนนอน"], ["caffeine", "ไม่มีคาเฟอีนช่วงเย็น"], ["room", "เตรียมห้องให้มืดและเย็นสบาย"]];
$("sleepChecks").innerHTML = sleepItems.map(([key, text]) => `<label class="check"><input type="checkbox" data-sleep="${key}" ${day[`sleep_${key}`] ? "checked" : ""}><span><b>${text}</b></span></label>`).join("");
document.querySelectorAll("[data-sleep]").forEach((input) => input.addEventListener("change", () => { day[`sleep_${input.dataset.sleep}`] = input.checked; saveState(); }));

function drawWeightChart() {
  const canvas = $("chart");
  const entries = Object.entries(state.days).sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, value: Number(values.weight) })).filter((item) => Number.isFinite(item.value) && item.value > 0).slice(-14);
  const empty = $("chartEmpty");
  if (entries.length < 2) { canvas.hidden = true; empty.hidden = false; return; }
  canvas.hidden = false; empty.hidden = true;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = 180;
  canvas.width = width * ratio; canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const values = entries.map((item) => item.value);
  const min = Math.min(...values) - .5; const max = Math.max(...values) + .5;
  const point = (value, index) => ({ x: 18 + (index * (width - 36)) / (entries.length - 1), y: height - 28 - ((value - min) / (max - min || 1)) * (height - 56) });
  ctx.strokeStyle = "#dfe7e3"; ctx.lineWidth = 1;
  [0, 1, 2].forEach((line) => { const y = 24 + line * 58; ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(width - 12, y); ctx.stroke(); });
  const gradient = ctx.createLinearGradient(0, 0, 0, height); gradient.addColorStop(0, "rgba(23,111,93,.22)"); gradient.addColorStop(1, "rgba(23,111,93,0)");
  ctx.beginPath(); entries.forEach((item, index) => { const p = point(item.value, index); index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.lineTo(width - 18, height - 22); ctx.lineTo(18, height - 22); ctx.closePath(); ctx.fillStyle = gradient; ctx.fill();
  ctx.beginPath(); entries.forEach((item, index) => { const p = point(item.value, index); index ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }); ctx.strokeStyle = "#176f5d"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.stroke();
  entries.forEach((item, index) => { const p = point(item.value, index); ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#176f5d"; ctx.lineWidth = 2; ctx.stroke(); });
}

function navigate(screenId) {
  document.querySelectorAll(".screen").forEach((screen) => screen.classList.toggle("active", screen.id === screenId));
  document.querySelectorAll(".bottom-nav [data-go]").forEach((button) => button.classList.toggle("active", button.dataset.go === screenId));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.go)));
$("openQuickCheck").addEventListener("click", () => { document.querySelector("#checks input")?.focus(); document.querySelector(".card:has(#checks)")?.scrollIntoView({ behavior: "smooth", block: "start" }); });

function toast(message) { const element = $("toast"); element.textContent = message; element.classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => element.classList.remove("show"), 1900); }

$("export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `pop-of-health-${dayKey}.json`; link.click(); URL.revokeObjectURL(link.href);
});
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { try { const imported = JSON.parse(reader.result); if (!imported || typeof imported !== "object" || typeof imported.days !== "object") throw new Error("Invalid backup"); localStorage.setItem(STORAGE_KEY, JSON.stringify(imported)); location.reload(); } catch { toast("ไฟล์สำรองไม่ถูกต้อง"); } };
  reader.readAsText(file);
});
$("wipe").addEventListener("click", () => { if (confirm("ลบข้อมูลสุขภาพทั้งหมดจากอุปกรณ์นี้? การดำเนินการนี้ย้อนกลับไม่ได้")) { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(LEGACY_KEY); location.reload(); } });

let installPrompt;
window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); installPrompt = event; $("install").classList.remove("hidden"); });
$("install").addEventListener("click", async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $("install").classList.add("hidden"); });
window.addEventListener("appinstalled", () => toast("ติดตั้ง Pop of Health แล้ว"));
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Service worker registration failed", error)));
window.addEventListener("resize", drawWeightChart);

renderDailyChecks();
updateSummary();
drawWeightChart();
