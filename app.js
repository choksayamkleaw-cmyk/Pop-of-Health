const STORAGE_KEY = "pop-of-health-v4";
const PREVIOUS_KEYS = ["pop-of-health-v3", "health2026_v2"];
const today = new Date();
const dayKey = localDateKey(today);
const $ = (id) => document.getElementById(id);

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function readState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) return JSON.parse(current);
    for (const key of PREVIOUS_KEYS) {
      const saved = localStorage.getItem(key);
      if (saved) {
        const migrated = JSON.parse(saved);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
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
state.nutritionGoals ??= { calories: 2000, protein: 110, carbs: 220, fat: 65, fiber: 25 };
state.customFoods ??= [];
state.recentFoodEntries ??= [];
state.hiddenFoods ??= [];
state.foodOverrides ??= {};
state.micronutrientGoals ??= { vitaminA: 900, vitaminC: 90, vitaminD: 20, vitaminB6: 1.7, vitaminB12: 2.4, folate: 400, calcium: 1300, iron: 18, magnesium: 420, potassium: 4700, zinc: 11, sodium: 2300 };
state.supplements ??= [];
const day = state.days[dayKey];
day.meals ??= {};
day.activities ??= [];
day.supplements ??= [];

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
  "Full Body และเดินเบา 15 นาที", "พัก หรือเดินเบาสบาย ๆ", "เดินเร็ว 2.5–3 กิโลเมตร",
  "พัก หรือเดินเบาสบาย ๆ", "Full Body และเดินเบา 15 นาที", "พักและยืดเหยียดเบา ๆ",
  "เดินเพิ่มระยะอย่างค่อยเป็นค่อยไป",
];
const plan = weeklyPlan[today.getDay()];
$("plan").textContent = plan;
$("trainingText").textContent = plan;

function updateDailyProgress() {
  const foodDone = Object.values(day.meals || {}).some((meal) => (meal.items || []).length || meal.skipped);
  const sleepDone = Boolean(day.cpapStart && day.wakeTime);
  const movementDone = Boolean(day.walkKm || day.workoutCompleted || day.activities.length);
  const completed = [foodDone, sleepDone, movementDone].filter(Boolean).length;
  $("progressCount").textContent = completed;
  $("heroTitle").textContent = completed === 3 ? "บันทึกครบทั้ง 3 หมวดแล้ว" : completed ? `บันทึกแล้ว ${completed} จาก 3 หมวด` : "เริ่มบันทึกวันนี้";
}

const savedFieldIds = ["weight", "waist", "activityType", "walkKm", "walkMinutes", "activeCalories", "totalActivityCalories", "avgBpm", "steps", "activityPace", "cpapStart", "wakeTime", "morningNote"];
savedFieldIds.forEach((id) => { if ($(id) && day[id] !== undefined && day[id] !== "") $(id).value = day[id]; });

function latestValues() {
  const result = {};
  Object.keys(state.days).sort().reverse().forEach((date) => {
    Object.entries(state.days[date]).forEach(([key, value]) => {
      if (result[key] === undefined && value !== undefined && value !== "") result[key] = value;
    });
  });
  return result;
}

function sleepDuration(start, wake) {
  if (!start || !wake) return null;
  const [startHour, startMinute] = start.split(":").map(Number);
  const [wakeHour, wakeMinute] = wake.split(":").map(Number);
  let minutes = wakeHour * 60 + wakeMinute - (startHour * 60 + startMinute);
  if (minutes <= 0) minutes += 24 * 60;
  if (minutes > 16 * 60) return null;
  return Math.round((minutes / 60) * 10) / 10;
}

function sleepDurationMinutes(start, wake) {
  const hours = sleepDuration(start, wake);
  return hours === null ? null : Math.round(hours * 60);
}

function formatDuration(minutes) {
  if (!Number.isFinite(Number(minutes)) || Number(minutes) <= 0) return "—";
  const rounded = Math.round(Number(minutes));
  const hours = Math.floor(rounded / 60); const remaining = rounded % 60;
  return `${hours ? `${hours} ชั่วโมง` : ""}${hours && remaining ? " " : ""}${remaining ? `${remaining} นาที` : ""}`;
}

function latestCompleteSleep() {
  for (const date of Object.keys(state.days).sort().reverse()) {
    const values = state.days[date];
    if (values.cpapStart && values.wakeTime) return values;
  }
  return null;
}

function updateSummary() {
  const latest = latestValues();
  $("weightNow").textContent = latest.weight ?? "—";
  const activityDistance = day.activities.reduce((sum, activity) => sum + Number(activity.distanceKm || 0), 0);
  $("walkNow").textContent = activityDistance ? Math.round(activityDistance * 100) / 100 : latest.walkKm ?? "—";
  const distance = activityDistance || Number(latest.walkKm || 0);
  $("fiveKbar").style.width = `${Math.min(100, (distance / 5) * 100)}%`;
  const latestSleep = latestCompleteSleep();
  const duration = latestSleep ? sleepDuration(latestSleep.cpapStart, latestSleep.wakeTime) : null;
  $("sleepNow").textContent = duration ?? "—";
  const todayNutrition = calculateNutrition();
  $("calorieNow").textContent = Math.round(todayNutrition.totals.calories);
  if (day.walkKm && day.walkMinutes) {
    const pace = Number(day.walkMinutes) / Number(day.walkKm);
    $("paceResult").textContent = Number.isFinite(pace) ? `Pace โดยประมาณ ${Math.floor(pace)}:${String(Math.round((pace % 1) * 60)).padStart(2, "0")} นาที/กม.` : "";
  }
}

function captureFields(ids) {
  ids.forEach((id) => {
    const value = $(id).value.trim();
    if (value === "") delete day[id]; else day[id] = value;
  });
  saveState(); updateSummary();
}

$("healthForm").addEventListener("submit", (event) => {
  event.preventDefault(); captureFields(["weight", "waist"]); drawWeightChart(); toast("บันทึกน้ำหนักและรอบเอวแล้ว");
});

let editingActivityId = null;

function activityFromForm() {
  const original = day.activities.find((item) => item.id === editingActivityId) || {};
  return {
    ...original,
    id: editingActivityId || `manual-${Date.now()}`,
    type: $("activityType").value,
    title: $("activityType").value,
    distanceKm: Number($("walkKm").value || 0),
    minutes: Number($("walkMinutes").value || 0),
    activeCalories: Number($("activeCalories").value || 0),
    totalCalories: Number($("totalActivityCalories").value || 0),
    avgBpm: Number($("avgBpm").value || 0),
    steps: Number($("steps").value || 0),
    pace: $("activityPace").value.trim(),
    source: original.source || (pendingHealthActivity ? "Mi Fitness · Health Connect" : "บันทึกเอง"),
  };
}

function fillActivityForm(activity) {
  editingActivityId = activity.id;
  $("activityType").value = [...$("activityType").options].some((option) => option.value === activity.type) ? activity.type : "อื่น ๆ";
  $("walkKm").value = activity.distanceKm || "";
  $("walkMinutes").value = activity.minutes || "";
  $("activeCalories").value = activity.activeCalories || "";
  $("totalActivityCalories").value = activity.totalCalories || "";
  $("avgBpm").value = activity.avgBpm || "";
  $("steps").value = activity.steps || "";
  $("activityPace").value = activity.pace || "";
  pendingHealthActivity = activity.source?.includes("Health Connect");
}

function renderSyncedActivities() {
  const list = $("healthConnectActivityList");
  list.replaceChildren();
  day.activities.filter((activity) => activity.source?.includes("Health Connect")).forEach((activity) => {
    const row = document.createElement("div"); row.className = "synced-activity";
    const copy = document.createElement("div");
    const title = document.createElement("strong"); title.textContent = activity.type || activity.title || "กิจกรรม";
    const detail = document.createElement("small");
    const facts = [activity.start, activity.minutes ? `${Math.round(activity.minutes)} นาที` : "", activity.activeCalories ? `${Math.round(activity.activeCalories)} kcal` : ""].filter(Boolean);
    detail.textContent = facts.join(" · "); copy.append(title, detail);
    const button = document.createElement("button"); button.type = "button"; button.textContent = "ดู/แก้ไข";
    button.addEventListener("click", () => { fillActivityForm(activity); $("walkForm").scrollIntoView({ behavior: "smooth", block: "start" }); });
    row.append(copy, button); list.append(row);
  });
}

$("walkForm").addEventListener("submit", (event) => {
  event.preventDefault(); captureFields(["activityType", "walkKm", "walkMinutes", "activeCalories", "totalActivityCalories", "avgBpm", "steps", "activityPace"]);
  const activity = activityFromForm();
  const existing = day.activities.findIndex((item) => item.id === activity.id);
  if (existing >= 0) day.activities[existing] = activity; else day.activities.push(activity);
  day.activitySource = activity.source; pendingHealthActivity = false; editingActivityId = null; saveState(); renderSyncedActivities(); updateDailyProgress(); updateSummary();
  toast("บันทึกกิจกรรมแล้ว");
});

function parseActivityOcr(text) {
  const clean = text.replace(/,/g, "").replace(/[|]/g, " ");
  const distance = clean.match(/(\d+(?:\.\d+)?)\s*km/i)?.[1];
  const duration = clean.match(/(\d{1,2}):(\d{2}):(\d{2})\s*(?:Time)?/i);
  const active = clean.match(/(\d+)\s*kcal\s*(?:Active kcal|Active)/i)?.[1] || clean.match(/Active kcal\D*(\d+)/i)?.[1];
  const total = clean.match(/(\d+)\s*kcal\s*(?:Total kcal|Total)/i)?.[1] || clean.match(/Total kcal\D*(\d+)/i)?.[1];
  const bpm = clean.match(/(\d+)\s*BPM/i)?.[1];
  const stepsMatch = clean.match(/(\d{3,6})\s*(?:Steps|ก้าว)/i)?.[1];
  const pace = clean.match(/(\d{1,2})['’:](\d{2})["”]?\s*(?:Avg pace|pace)?/i);
  return { distance, minutes: duration ? Math.round(((Number(duration[1]) * 60 + Number(duration[2]) + Number(duration[3]) / 60) * 100)) / 100 : null, active, total, bpm, steps: stepsMatch, pace: pace ? `${pace[1]}:${pace[2]}` : null };
}

$("activityPhoto").addEventListener("change", async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  if (!window.Tesseract) { $("ocrStatus").textContent = "โหลดตัวอ่านภาพไม่ได้ กรุณาตรวจอินเทอร์เน็ต"; return; }
  try {
    $("ocrStatus").textContent = "กำลังอ่านรูป… 0%";
    const worker = await Tesseract.createWorker("eng", 1, { logger: (message) => { if (message.status === "recognizing text") $("ocrStatus").textContent = `กำลังอ่านรูป… ${Math.round(message.progress * 100)}%`; } });
    const result = await worker.recognize(file); await worker.terminate();
    const values = parseActivityOcr(result.data.text);
    if (values.distance) $("walkKm").value = values.distance;
    if (values.minutes) $("walkMinutes").value = values.minutes;
    if (values.active) $("activeCalories").value = values.active;
    if (values.total) $("totalActivityCalories").value = values.total;
    if (values.bpm) $("avgBpm").value = values.bpm;
    if (values.steps) $("steps").value = values.steps;
    if (values.pace) $("activityPace").value = values.pace;
    if (/running|run/i.test(result.data.text)) $("activityType").value = "วิ่งกลางแจ้ง"; else if (/walking|walk/i.test(result.data.text)) $("activityType").value = "เดิน";
    const found = Object.values(values).filter(Boolean).length;
    $("ocrStatus").textContent = found ? `อ่านได้ ${found} ค่า — กรุณาตรวจความถูกต้องก่อนบันทึก` : "อ่านตัวเลขไม่สำเร็จ กรุณากรอกเอง";
  } catch (error) { console.error(error); $("ocrStatus").textContent = "อ่านรูปไม่สำเร็จ กรุณากรอกเอง"; }
});

document.querySelectorAll("[data-symptom]").forEach((input) => {
  input.checked = (day.morningSymptoms || []).includes(input.dataset.symptom);
});
$("sleepForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const durationMinutes = sleepDurationMinutes($("cpapStart").value, $("wakeTime").value);
  if (!durationMinutes) { toast("กรุณาตรวจเวลาเริ่มใส่ CPAP และเวลาตื่น"); return; }
  captureFields(["cpapStart", "wakeTime", "morningNote"]);
  day.morningSymptoms = [...document.querySelectorAll("[data-symptom]:checked")].map((input) => input.dataset.symptom);
  day.cpap = Boolean(day.cpapStart);
  saveState(); renderSleepSummary(); updateSummary(); updateDailyProgress(); toast("บันทึกการนอนแล้ว");
});

function renderSleepSummary() {
  const durationMinutes = sleepDurationMinutes(day.cpapStart, day.wakeTime);
  const symptoms = day.morningSymptoms || [];
  if (!durationMinutes) { $("sleepSummary").textContent = "ยังไม่มีข้อมูลเมื่อคืน"; return; }
  $("sleepSummary").textContent = `ใส่ CPAP ${formatDuration(durationMinutes)}${symptoms.length ? ` · ${symptoms.join(", ")}` : ""}`;
}

let pendingHealthActivity = false;
function renderWatchSleep() {
  const sleep = day.watchSleep;
  if (!sleep) { $("watchSleepSummary").textContent = "ยังไม่ได้นำเข้าการนอนจากนาฬิกา"; return; }
  $("watchSleepSummary").textContent = `นาฬิกาจับได้ ${formatDuration(sleep.minutes)} · ${sleep.start}–${sleep.end}`;
  $("healthConnectSleepStatus").textContent = "นำเข้าจาก Mi Fitness ผ่าน Health Connect · ข้อมูลนี้ไม่แทนเวลาใช้ CPAP";
  $("healthConnectSleepCard").classList.add("is-synced");
}

function requestHealthConnectSync(mode, cardId, statusId) {
  if (!window.PopHealthAndroid) { toast("ฟังก์ชันนี้ใช้ได้ใน Pop of Health เวอร์ชัน Android"); return; }
  $(cardId).classList.add("is-syncing");
  $(statusId).textContent = "กำลังขอสิทธิ์และอ่านข้อมูลจาก Health Connect…";
  if (typeof window.PopHealthAndroid.requestPermissionsAndSyncMode === "function") {
    window.PopHealthAndroid.requestPermissionsAndSyncMode(mode);
  } else {
    window.PopHealthAndroid.requestPermissionsAndSync();
  }
}

window.PopHealthNative = {
  receiveHealthData(payload) {
    let data;
    try { data = typeof payload === "string" ? JSON.parse(payload) : payload; } catch { data = null; }
    ["healthConnectActivityCard", "healthConnectSleepCard"].forEach((id) => $(id).classList.remove("is-syncing"));
    if (!data) { this.healthConnectError("อ่านข้อมูลที่ได้รับไม่สำเร็จ"); return; }
    if (data.mode === "sleep") {
      if (data.sleep) {
        day.watchSleep = { start: data.sleep.start, end: data.sleep.end, minutes: Number(data.sleep.minutes), source: "Mi Fitness · Health Connect" };
        renderWatchSleep(); saveState();
      } else $("healthConnectSleepStatus").textContent = "ยังไม่พบข้อมูลการนอนในช่วง 48 ชั่วโมงล่าสุด";
    }
    const receivedActivities = data.activities || (data.activity ? [data.activity] : []);
    if (data.mode === "activity" && receivedActivities.length) {
      receivedActivities.forEach((activity) => {
        activity.source = "Mi Fitness · Health Connect";
        const existing = day.activities.findIndex((item) => item.id === activity.id);
        if (existing >= 0) day.activities[existing] = activity; else day.activities.push(activity);
      });
      fillActivityForm(receivedActivities[receivedActivities.length - 1]);
      saveState(); renderSyncedActivities(); updateDailyProgress(); updateSummary();
      $("healthConnectActivityStatus").textContent = `นำเข้าแล้ว ${receivedActivities.length} กิจกรรม · แตะดู/แก้ไขได้`;
      $("healthConnectActivityCard").classList.add("is-synced");
    } else if (data.mode === "activity") $("healthConnectActivityStatus").textContent = "ยังไม่พบกิจกรรมที่รองรับในวันนี้";
    toast("นำเข้าข้อมูลจาก Health Connect แล้ว");
  },
  healthConnectError(message, mode) {
    const target = mode === "sleep" ? "Sleep" : mode === "activity" ? "Activity" : "";
    if (target) {
      $(`healthConnect${target}Card`).classList.remove("is-syncing");
      $(`healthConnect${target}Status`).textContent = message;
    } else {
      ["healthConnectActivityCard", "healthConnectSleepCard"].forEach((id) => $(id).classList.remove("is-syncing"));
      $("healthConnectActivityStatus").textContent = message;
      $("healthConnectSleepStatus").textContent = message;
    }
    toast(message);
  },
};

if (window.PopHealthAndroid) {
  $("healthConnectActivityCard").classList.remove("hidden");
  $("healthConnectSleepCard").classList.remove("hidden");
}
renderSyncedActivities();
$("syncHealthConnectActivity").addEventListener("click", () => requestHealthConnectSync("activity", "healthConnectActivityCard", "healthConnectActivityStatus"));
$("syncHealthConnectSleep").addEventListener("click", () => requestHealthConnectSync("sleep", "healthConnectSleepCard", "healthConnectSleepStatus"));

// Nutrition values are approximate typical values per stated base portion.
const micronutrients = [
  { key: "vitaminA", label: "วิตามิน A", unit: "mcg RAE" },
  { key: "vitaminC", label: "วิตามิน C", unit: "mg" },
  { key: "vitaminD", label: "วิตามิน D", unit: "mcg" },
  { key: "vitaminB6", label: "วิตามิน B6", unit: "mg" },
  { key: "vitaminB12", label: "วิตามิน B12", unit: "mcg" },
  { key: "folate", label: "โฟเลต", unit: "mcg DFE" },
  { key: "calcium", label: "แคลเซียม", unit: "mg" },
  { key: "iron", label: "ธาตุเหล็ก", unit: "mg" },
  { key: "magnesium", label: "แมกนีเซียม", unit: "mg" },
  { key: "potassium", label: "โพแทสเซียม", unit: "mg" },
  { key: "zinc", label: "สังกะสี", unit: "mg" },
  { key: "sodium", label: "โซเดียม", unit: "mg", maximum: true },
];

const builtInMicronutrients = {
  "เนื้อวัวสุก": { vitaminD: .1, vitaminB6: .35, vitaminB12: 2.5, folate: 9, calcium: 18, iron: 2.6, magnesium: 21, potassium: 318, zinc: 6.3, sodium: 72 },
  "อกไก่สุก": { vitaminA: 6, vitaminD: .1, vitaminB6: .6, vitaminB12: .3, folate: 4, calcium: 15, iron: 1, magnesium: 29, potassium: 256, zinc: 1, sodium: 74 },
  "เนื้อหมูสุก": { vitaminA: 2, vitaminD: .5, vitaminB6: .46, vitaminB12: .7, folate: 5, calcium: 19, iron: 1, magnesium: 24, potassium: 423, zinc: 2.4, sodium: 62 },
  "นมโอ๊ต": { vitaminB6: .01, folate: 1, calcium: 12, iron: .2, magnesium: 6, potassium: 45, zinc: .1, sodium: 40 },
  "ข้าวกล้องสุก": { vitaminB6: .15, folate: 9, calcium: 3, iron: .6, magnesium: 39, potassium: 86, zinc: .7, sodium: 4 },
  "ข้าวสวย": { vitaminB6: .09, folate: 3, calcium: 10, iron: .2, magnesium: 12, potassium: 35, zinc: .5, sodium: 1 },
  "ไข่": { vitaminA: 80, vitaminD: 1.1, vitaminB6: .09, vitaminB12: .6, folate: 24, calcium: 28, iron: .9, magnesium: 6, potassium: 69, zinc: .6, sodium: 71 },
  "เต้าหู้": { vitaminC: .2, vitaminB6: .05, folate: 29, calcium: 200, iron: 2.7, magnesium: 58, potassium: 237, zinc: 1.6, sodium: 14 },
  "ปลาเนื้อขาวสุก": { vitaminA: 10, vitaminD: 3, vitaminB6: .3, vitaminB12: 2, folate: 5, calcium: 20, iron: .5, magnesium: 30, potassium: 350, zinc: .5, sodium: 80 },
  "ผักรวม": { vitaminA: 250, vitaminC: 30, vitaminB6: .15, folate: 60, calcium: 40, iron: 1.2, magnesium: 25, potassium: 300, zinc: .4, sodium: 40 },
  "กล้วย": { vitaminA: 3, vitaminC: 10, vitaminB6: .43, folate: 24, calcium: 6, iron: .3, magnesium: 32, potassium: 422, zinc: .2, sodium: 1 },
  "แอปเปิล": { vitaminA: 5, vitaminC: 8.4, vitaminB6: .08, folate: 5, calcium: 11, iron: .2, magnesium: 9, potassium: 195, zinc: .1, sodium: 2 },
  "ขนมปัง": { vitaminB6: .07, folate: 40, calcium: 40, iron: 1, magnesium: 23, potassium: 80, zinc: .5, sodium: 140 },
  "เวย์โปรตีน": { calcium: 130, iron: .4, magnesium: 20, potassium: 160, zinc: .5, sodium: 130 },
  "โยเกิร์ตธรรมชาติ": { vitaminA: 27, vitaminC: .5, vitaminD: .1, vitaminB6: .05, vitaminB12: .4, folate: 7, calcium: 183, iron: .1, magnesium: 17, potassium: 234, zinc: .9, sodium: 70 },
  "นม": { vitaminA: 46, vitaminD: .1, vitaminB6: .04, vitaminB12: .45, folate: 5, calcium: 113, magnesium: 10, potassium: 132, zinc: .4, sodium: 43 },
  "อะโวคาโด": { vitaminA: 7, vitaminC: 10, vitaminB6: .26, folate: 81, calcium: 12, iron: .55, magnesium: 29, potassium: 485, zinc: .64, sodium: 7 },
};

const builtInFoodDatabase = [
  { aliases: ["เนื้อสไลด์", "เนื้อวัว", "เนื้อทอด", "เนื้อ"], name: "เนื้อวัวสุก", basis: 100, unit: "g", n: [250, 26, 0, 17, 0] },
  { aliases: ["อกไก่", "ไก่ย่าง", "ไก่ต้ม"], name: "อกไก่สุก", basis: 100, unit: "g", n: [165, 31, 0, 3.6, 0] },
  { aliases: ["หมูไม่ติดมัน", "หมูย่าง", "หมูต้ม"], name: "เนื้อหมูสุก", basis: 100, unit: "g", n: [242, 27, 0, 14, 0] },
  { aliases: ["นมโอ๊ต", "oat milk"], name: "นมโอ๊ต", basis: 100, unit: "ml", n: [45, 1, 6.7, 1.5, .8] },
  { aliases: ["ข้าวกล้อง"], name: "ข้าวกล้องสุก", basis: 100, unit: "g", n: [123, 2.7, 25.6, 1, 1.6] },
  { aliases: ["ข้าวสวย", "ข้าวขาว", "ข้าว"], name: "ข้าวสวย", basis: 100, unit: "g", n: [130, 2.7, 28.2, .3, .4] },
  { aliases: ["ไข่ต้ม", "ไข่ดาว", "ไข่"], name: "ไข่", basis: 1, unit: "piece", n: [72, 6.3, .4, 4.8, 0] },
  { aliases: ["เต้าหู้"], name: "เต้าหู้", basis: 100, unit: "g", n: [144, 17, 3, 9, 2.3] },
  { aliases: ["ปลา"], name: "ปลาเนื้อขาวสุก", basis: 100, unit: "g", n: [150, 26, 0, 5, 0] },
  { aliases: ["ผักรวม", "ผัก"], name: "ผักรวม", basis: 100, unit: "g", n: [35, 2, 7, .3, 3] },
  { aliases: ["กล้วย"], name: "กล้วย", basis: 1, unit: "piece", n: [105, 1.3, 27, .4, 3.1] },
  { aliases: ["แอปเปิล", "แอปเปิ้ล"], name: "แอปเปิล", basis: 1, unit: "piece", n: [95, .5, 25, .3, 4.4] },
  { aliases: ["ขนมปังโฮลวีต", "ขนมปัง"], name: "ขนมปัง", basis: 1, unit: "slice", n: [80, 3, 14, 1, 2] },
  { aliases: ["เวย์", "whey"], name: "เวย์โปรตีน", basis: 1, unit: "scoop", n: [120, 24, 3, 2, 0] },
  { aliases: ["โยเกิร์ต"], name: "โยเกิร์ตธรรมชาติ", basis: 100, unit: "g", n: [63, 5.3, 7, 1.6, 0] },
  { aliases: ["นมวัว", "นมสด", "นม"], name: "นม", basis: 100, unit: "ml", n: [61, 3.2, 4.8, 3.3, 0] },
  { aliases: ["น้ำมัน"], name: "น้ำมันปรุงอาหาร", basis: 1, unit: "tbsp", n: [119, 0, 0, 13.5, 0] },
  { aliases: ["อะโวคาโด", "อโวคาโด", "avocado"], name: "อะโวคาโด", basis: 100, unit: "g", n: [160, 2, 8.5, 14.7, 6.7] },
];

function allFoodDatabase() {
  const custom = state.customFoods.map((food) => ({ aliases: [food.name.toLowerCase()], name: food.name, basis: food.basis, unit: food.unit, n: food.n, m: food.m || {}, custom: true }));
  const builtIn = builtInFoodDatabase.map((food) => {
    const override = state.foodOverrides[food.name];
    const withMicros = { ...food, m: builtInMicronutrients[food.name] || {} };
    return override ? { ...withMicros, basis: override.basis, unit: override.unit, n: override.n, m: override.m || withMicros.m, overridden: true } : withMicros;
  });
  return [...custom, ...builtIn].sort((a, b) => Math.max(...b.aliases.map((x) => x.length)) - Math.max(...a.aliases.map((x) => x.length)));
}

function activeFoodDatabase() {
  return allFoodDatabase().filter((food) => !state.hiddenFoods.includes(food.name));
}

function foodCategory(food) {
  if (food.custom) return "อาหารของฉัน";
  if (/นม|โยเกิร์ต|เวย์/.test(food.name)) return "นมและโปรตีนเสริม";
  if (/ข้าว|ขนมปัง/.test(food.name)) return "ข้าวและแป้ง";
  if (/กล้วย|แอปเปิล|อะโวคาโด/.test(food.name)) return "ผลไม้";
  if (/ผัก/.test(food.name)) return "ผัก";
  if (/น้ำมัน/.test(food.name)) return "ไขมันปรุงอาหาร";
  return "เนื้อสัตว์ ไข่ และเต้าหู้";
}

const thaiDigits = { "๐": "0", "๑": "1", "๒": "2", "๓": "3", "๔": "4", "๕": "5", "๖": "6", "๗": "7", "๘": "8", "๙": "9" };
function normalizeFoodText(text) { return text.toLowerCase().replace(/[๐-๙]/g, (digit) => thaiDigits[digit]).trim(); }

function parseFoodLine(rawLine) {
  const line = normalizeFoodText(rawLine);
  const food = activeFoodDatabase().find((entry) => entry.aliases.some((alias) => line.includes(alias)) && !(entry.name === "น้ำมันปรุงอาหาร" && /ไร้\s*น้ำมัน|ไม่ใส่\s*น้ำมัน/.test(line)));
  if (!food) return null;
  const amountMatch = line.match(/(\d+(?:\.\d+)?)/);
  let amount = amountMatch ? Number(amountMatch[1]) : food.basis;
  let scale;
  const hasGram = /กรัม|\bg\b/.test(line); const hasMl = /มล|มิลลิลิตร|\bml\b/.test(line);
  const hasPiece = /ฟอง|ลูก|ชิ้น|แผ่น/.test(line); const hasTbsp = /ช้อนโต๊ะ|tbsp/.test(line); const hasScoop = /สกู๊ป|scoop/.test(line);
  if (food.unit === "tbsp" && !hasTbsp) return null;
  if (food.unit === "scoop" && !hasScoop && amountMatch) return null;
  if (food.unit === "piece" && (hasGram || hasMl || hasTbsp)) return null;
  if (food.unit === "g" && (hasMl || hasTbsp || hasScoop)) return null;
  if (food.unit === "ml" && (hasGram || hasPiece || hasTbsp)) return null;
  if (food.unit === "g" && /ทัพพี/.test(line)) scale = (amount * 80) / food.basis;
  else if (food.unit === "g" && /กิโล|\bkg\b/.test(line)) scale = (amount * 1000) / food.basis;
  else if (food.unit === "ml" && /ลิตร|\bl\b/.test(line)) scale = (amount * 1000) / food.basis;
  else scale = amount / food.basis;
  if (!Number.isFinite(scale) || scale <= 0 || scale > 100) return null;
  return { name: food.name, amount, unit: food.unit, nutrients: food.n.map((value) => value * scale) };
}

function splitFoodEntries(text) {
  return text.split(/[\n,;]+/).flatMap((rawPart) => {
    const part = normalizeFoodText(rawPart);
    if (!part) return [];
    const matches = [];
    activeFoodDatabase().filter((food) => !(food.name === "น้ำมันปรุงอาหาร" && /ไร้\s*น้ำมัน|ไม่ใส่\s*น้ำมัน/.test(part))).forEach((food) => food.aliases.forEach((alias) => {
      const index = part.indexOf(alias);
      if (index >= 0) matches.push({ index, length: alias.length });
    }));
    const starts = matches.sort((a, b) => a.index - b.index || b.length - a.length).filter((match, index, all) => index === 0 || match.index !== all[index - 1].index).map((match) => match.index);
    if (starts.length <= 1) return [part];
    return starts.map((start, index) => part.slice(start, starts[index + 1] ?? part.length).trim()).filter(Boolean);
  });
}

const mealIds = ["breakfast", "lunch", "dinner", "snack"];
const foodUnitLabels = { g: "กรัม", ml: "มล.", piece: "ชิ้น/ฟอง/ลูก", slice: "แผ่น", tbsp: "ช้อนโต๊ะ", scoop: "สกู๊ป" };
mealIds.forEach((mealId) => {
  day.meals[mealId] ??= { text: "", skipped: false };
  day.meals[mealId].items ??= [];
  day.meals[mealId].legacyUnknown ??= [];
  if (!day.meals[mealId].items.length && day.meals[mealId].text) {
    splitFoodEntries(day.meals[mealId].text).forEach((line) => {
      const parsed = parseFoodLine(line);
      if (parsed) day.meals[mealId].items.push({ name: parsed.name, amount: parsed.amount });
      else day.meals[mealId].legacyUnknown.push(line);
    });
    day.meals[mealId].text = "";
  }
  const skip = document.querySelector(`[data-skip="${mealId}"]`);
  skip.checked = Boolean(day.meals[mealId].skipped);
  const card = document.querySelector(`[data-meal-card="${mealId}"]`);
  card.classList.toggle("is-skipped", skip.checked);
  skip.addEventListener("change", () => {
    day.meals[mealId].skipped = skip.checked; card.classList.toggle("is-skipped", skip.checked); saveMeals(); renderMealItems(mealId); renderNutrition();
  });
});
saveState();
$("ifDay").checked = Boolean(day.ifDay);
$("ifDay").addEventListener("change", () => { day.ifDay = $("ifDay").checked; saveState(); renderNutrition(); });

function foodByName(name) {
  return allFoodDatabase().find((food) => food.name === name);
}

function activeFoodByName(name) {
  return activeFoodDatabase().find((food) => food.name === name);
}

function foodOptionMarkup() {
  state.recentFoodEntries = state.recentFoodEntries.filter((entry) => activeFoodByName(entry.name));
  const recentOptions = state.recentFoodEntries.length ? `<optgroup label="เคยเพิ่มล่าสุด">${state.recentFoodEntries.map((entry, index) => `<option value="recent:${index}">${escapeHtml(entry.name)} · ${entry.amount} ${foodUnitLabels[foodByName(entry.name).unit]}</option>`).join("")}</optgroup>` : "";
  const catalog = activeFoodDatabase().map((food) => `<option value="food:${encodeURIComponent(food.name)}">${escapeHtml(food.name)} · ต่อ ${food.basis} ${foodUnitLabels[food.unit]}</option>`).join("");
  return `<option value="">— เลือกอาหาร —</option>${recentOptions}<optgroup label="อาหารทั้งหมด">${catalog}</optgroup><option value="new-food">＋ เพิ่มอาหารใหม่…</option>`;
}

function selectedFoodEntry(mealId) {
  const select = $(`food-${mealId}`);
  if (!select.value) return null;
  if (select.value.startsWith("recent:")) return state.recentFoodEntries[Number(select.value.split(":")[1])] || null;
  return { name: decodeURIComponent(select.value.slice(5)), amount: null };
}

function updateMealPicker(mealId) {
  if ($(`food-${mealId}`).value === "new-food") { openCustomFoodEditor("", mealId); return; }
  const selected = selectedFoodEntry(mealId);
  const food = selected && foodByName(selected.name);
  if (!food) { $(`unit-${mealId}`).textContent = "หน่วย"; return; }
  $(`amount-${mealId}`).value = selected.amount ?? food.basis;
  $(`unit-${mealId}`).textContent = foodUnitLabels[food.unit];
}

function renderMealPickers() {
  mealIds.forEach((mealId) => {
    $(`food-${mealId}`).innerHTML = foodOptionMarkup();
    $(`food-${mealId}`).onchange = () => updateMealPicker(mealId);
    renderMealItems(mealId);
  });
}

function renderMealItems(mealId) {
  const meal = day.meals[mealId];
  const container = $(`items-${mealId}`);
  container.innerHTML = meal.items.length ? meal.items.map((item, index) => {
    const food = foodByName(item.name);
    const unit = food ? foodUnitLabels[food.unit] : "หน่วย";
    return `<div class="meal-item"><div><strong>${escapeHtml(item.name)}</strong><span>${item.amount} ${unit}</span></div><div class="meal-item-actions"><button class="info-food" type="button" data-info-meal="${mealId}" data-index="${index}">ดูสารอาหาร</button><button type="button" data-remove-meal="${mealId}" data-index="${index}" aria-label="ลบ ${escapeHtml(item.name)}">×</button></div></div>`;
  }).join("") : `<p class="meal-empty">ยังไม่มีรายการในมื้อนี้</p>`;
  container.querySelectorAll("[data-remove-meal]").forEach((button) => button.addEventListener("click", () => {
    meal.items.splice(Number(button.dataset.index), 1); saveMeals(); renderMealItems(mealId); renderNutrition();
  }));
  container.querySelectorAll("[data-info-meal]").forEach((button) => button.addEventListener("click", () => showNutritionInfo(meal.items[Number(button.dataset.index)])));
}

function showNutritionInfo(item, suppliedFood = null) {
  const food = suppliedFood || foodByName(item.name); if (!food) return;
  const scale = Number(item.amount) / food.basis;
  const values = food.n.map((value) => Math.round(value * scale * 10) / 10);
  const microValues = micronutrients.map((nutrient) => [nutrient.label, Math.round(Number(food.m?.[nutrient.key] || 0) * scale * 100) / 100, nutrient.unit]).filter(([, value]) => value > 0);
  $("nutritionDialogTitle").textContent = food.name;
  $("nutritionDialogPortion").textContent = `${item.amount} ${foodUnitLabels[food.unit]}`;
  $("nutritionDialogGrid").innerHTML = [["พลังงาน", values[0], "kcal"], ["โปรตีน", values[1], "กรัม"], ["คาร์บ", values[2], "กรัม"], ["ไขมัน", values[3], "กรัม"], ["ใยอาหาร", values[4], "กรัม"], ...microValues].map(([label, value, unit]) => `<div><small>${label}</small><strong>${value}</strong><span>${unit}</span></div>`).join("");
  $("nutritionDialog").showModal();
}

document.querySelectorAll("[data-add-meal]").forEach((button) => button.addEventListener("click", () => {
  const mealId = button.dataset.addMeal;
  const selected = selectedFoodEntry(mealId);
  const food = selected && foodByName(selected.name);
  const amount = Number($(`amount-${mealId}`).value);
  if (!food || !Number.isFinite(amount) || amount <= 0) { toast("กรุณาเลือกอาหารและใส่ปริมาณ"); return; }
  day.meals[mealId].items.push({ name: food.name, amount });
  state.recentFoodEntries = [{ name: food.name, amount }, ...state.recentFoodEntries.filter((entry) => !(entry.name === food.name && Number(entry.amount) === amount))].slice(0, 10);
  saveMeals(); renderMealPickers(); renderNutrition(); toast(`เพิ่ม ${food.name} แล้ว`);
}));

function calculateNutrition() {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  const foodMicros = Object.fromEntries(micronutrients.map(({ key }) => [key, 0]));
  const supplementMicros = Object.fromEntries(micronutrients.map(({ key }) => [key, 0]));
  const mealResults = {};
  const unknown = [];
  mealIds.forEach((mealId) => {
    const meal = day.meals[mealId] || { items: [], skipped: false };
    const mealTotal = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, count: 0 };
    if (!meal.skipped) {
      meal.items.forEach((item) => {
        const food = foodByName(item.name);
        if (!food) { unknown.push(item.name); return; }
        const scale = Number(item.amount) / food.basis;
        ["calories", "protein", "carbs", "fat", "fiber"].forEach((key, index) => { const value = food.n[index] * scale; mealTotal[key] += value; totals[key] += value; });
        micronutrients.forEach(({ key }) => { foodMicros[key] += Number(food.m?.[key] || 0) * scale; });
        mealTotal.count += 1;
      });
      (meal.legacyUnknown || []).forEach((line) => {
        const parsed = parseFoodLine(line);
        if (!parsed) { unknown.push(line); return; }
        ["calories", "protein", "carbs", "fat", "fiber"].forEach((key, index) => { mealTotal[key] += parsed.nutrients[index]; totals[key] += parsed.nutrients[index]; });
        mealTotal.count += 1;
      });
    }
    mealResults[mealId] = mealTotal;
  });
  day.supplements.forEach((entry) => {
    const supplement = state.supplements.find((item) => item.id === entry.id);
    if (!supplement || !entry.taken) return;
    micronutrients.forEach(({ key }) => { supplementMicros[key] += Number(supplement.m?.[key] || 0) * Number(entry.amount || 1); });
  });
  const micronutrientTotals = Object.fromEntries(micronutrients.map(({ key }) => [key, foodMicros[key] + supplementMicros[key]]));
  return { totals, mealResults, unknown, foodMicros, supplementMicros, micronutrientTotals };
}

function saveMeals() {
  day.foodLog = mealIds.some((mealId) => day.meals[mealId].items.length || day.meals[mealId].skipped);
  saveState(); updateSummary(); updateDailyProgress();
}

function renderNutrition() {
  const { totals, mealResults, unknown, foodMicros, supplementMicros, micronutrientTotals } = calculateNutrition();
  const goals = state.nutritionGoals;
  $("totalCalories").textContent = Math.round(totals.calories);
  $("calorieNow").textContent = Math.round(totals.calories);
  $("nutritionHeadline").textContent = day.ifDay ? "โหมด IF · นับเฉพาะมื้อที่บันทึก" : totals.calories ? "รวมจากรายการที่ฐานข้อมูลรู้จัก" : "ยังไม่มีรายการอาหารวันนี้";
  const rows = [["พลังงาน", "calories", "kcal"], ["โปรตีน", "protein", "ก."], ["คาร์บ", "carbs", "ก."], ["ไขมัน", "fat", "ก."], ["ใยอาหาร", "fiber", "ก."]];
  $("nutritionProgress").innerHTML = rows.map(([label, key, unit]) => {
    const percent = goals[key] ? (totals[key] / goals[key]) * 100 : 0;
    return `<div class="nutrient-row ${percent > 110 ? "over" : ""}"><span>${label}</span><div class="nutrient-bar"><i style="width:${Math.min(100, percent)}%"></i></div><span>${Math.round(totals[key] * 10) / 10} / ${goals[key]} ${unit}</span></div>`;
  }).join("");
  const remaining = rows.map(([label, key, unit]) => `${label} ${Math.max(0, Math.round((goals[key] - totals[key]) * 10) / 10)} ${unit}`).join(" · ");
  $("nutritionRemaining").innerHTML = `<strong>ยังเหลือตามเป้าหมายที่ตั้งไว้</strong><br>${remaining}`;
  mealIds.forEach((mealId) => {
    const result = mealResults[mealId];
    const skipped = day.meals[mealId].skipped;
    $(`result-${mealId}`).textContent = skipped ? "งดมื้อนี้" : result.count ? `ประมาณ ${Math.round(result.calories)} kcal · โปรตีน ${Math.round(result.protein * 10) / 10} ก.` : "";
  });
  $("unknownFoods").classList.toggle("hidden", unknown.length === 0);
  $("unknownFoods").innerHTML = unknown.length ? `<strong>ยังคำนวณไม่ได้</strong><br>${unknown.map(escapeHtml).join(" · ")}<br><small>เพิ่ม kcal ของอาหารนี้เองได้ แล้วกดคำนวณอีกครั้ง</small><button class="unknown-add-button" type="button">＋ เพิ่มอาหารนี้ในอาหารของฉัน</button>` : "";
  $("unknownFoods").querySelector("button")?.addEventListener("click", () => openCustomFoodEditor(unknown[0]));
  const hasFood = totals.calories > 0;
  $("micronutrientHeadline").textContent = hasFood ? "เปรียบเทียบกับเป้าหมายรายวันจากอาหารที่บันทึก" : "เพิ่มอาหารเพื่อดูว่าวันนี้ได้รับอะไรแล้วบ้าง";
  $("micronutrientSummary").innerHTML = micronutrients.map((nutrient) => {
    const goal = Number(state.micronutrientGoals[nutrient.key] || 0);
    const foodValue = foodMicros[nutrient.key]; const supplementValue = supplementMicros[nutrient.key]; const total = micronutrientTotals[nutrient.key];
    const percent = goal ? (total / goal) * 100 : 0;
    const status = nutrient.maximum
      ? (total > goal ? `เกินแนวทาง ${formatNutrient(total - goal)} ${nutrient.unit}` : `ยังอยู่ต่ำกว่าเกณฑ์สูงสุด ${formatNutrient(goal - total)} ${nutrient.unit}`)
      : (total >= goal ? "ถึงเป้าหมายแล้ว" : `ยังไม่ถึง ${formatNutrient(goal - total)} ${nutrient.unit}`);
    return `<div class="micro-row ${nutrient.maximum && total > goal ? "over" : total >= goal ? "met" : ""}"><div><strong>${nutrient.label}</strong><small>อาหาร ${formatNutrient(foodValue)} + เสริม ${formatNutrient(supplementValue)} ${nutrient.unit}</small></div><div class="micro-meter"><i style="width:${Math.min(100, percent)}%"></i></div><div><b>${formatNutrient(total)} / ${formatNutrient(goal)} ${nutrient.unit}</b><small>${status}</small></div></div>`;
  }).join("");
}

function formatNutrient(value) { return Math.round(Number(value || 0) * 100) / 100; }

function escapeHtml(text) { const div = document.createElement("div"); div.textContent = text; return div.innerHTML; }
function micronutrientFields(prefix, values = {}) {
  return micronutrients.map(({ key, label, unit }) => `<label>${label} (${unit})<input id="${prefix}${key}" type="number" min="0" step="any" value="${Number(values[key] || 0) || ""}"></label>`).join("");
}
function readMicronutrientFields(prefix) {
  return Object.fromEntries(micronutrients.map(({ key }) => [key, Math.max(0, Number($(`${prefix}${key}`)?.value) || 0)]));
}
$("customFoodMicroFields").innerHTML = micronutrientFields("customFoodMicro-");
$("supplementMicroFields").innerHTML = micronutrientFields("supplementMicro-");
$("microGoalFields").innerHTML = micronutrientFields("microGoal-", state.micronutrientGoals);

let customFoodTargetMeal = null;
let editingFoodOriginalName = null;
function openCustomFoodEditor(suggestedName = "", mealId = null) {
  $("customFoodForm").reset();
  customFoodTargetMeal = mealId;
  editingFoodOriginalName = null;
  $("customFoodName").disabled = false;
  $("customFoodDialogTitle").textContent = "เพิ่มอาหารและ kcal ของฉัน";
  $("customFoodSubmit").textContent = mealId ? "บันทึกอาหารและเลือกในมื้อนี้" : "บันทึกอาหาร";
  if (suggestedName) $("customFoodName").value = suggestedName.replace(/\d+(?:\.\d+)?\s*(กรัม|มล\.?|ฟอง|ลูก|ชิ้น|แผ่น).*$/i, "").trim();
  $("customFoodMicroFields").innerHTML = micronutrientFields("customFoodMicro-");
  $("customFoodDialog").showModal();
  setTimeout(() => $("customFoodName").focus(), 100);
}

function editFood(food) {
  customFoodTargetMeal = null;
  editingFoodOriginalName = food.name;
  $("customFoodForm").reset();
  $("customFoodName").value = food.name;
  $("customFoodName").disabled = true;
  $("customFoodAmount").value = food.basis;
  $("customFoodUnit").value = food.unit;
  ["customFoodCalories", "customFoodProtein", "customFoodCarbs", "customFoodFat", "customFoodFiber"].forEach((id, index) => { $(id).value = food.n[index]; });
  $("customFoodMicroFields").innerHTML = micronutrientFields("customFoodMicro-", food.m || {});
  $("customFoodDialogTitle").textContent = `แก้ไขสารอาหาร · ${food.name}`;
  $("customFoodSubmit").textContent = "บันทึกค่าที่แก้ไข";
  $("customFoodDialog").showModal();
  setTimeout(() => $("customFoodAmount").focus(), 100);
}
$("mealForm").addEventListener("submit", (event) => event.preventDefault());

[["goalCalories", "calories"], ["goalProtein", "protein"], ["goalCarbs", "carbs"], ["goalFat", "fat"], ["goalFiber", "fiber"]].forEach(([id, key]) => { $(id).value = state.nutritionGoals[key]; });
$("saveNutritionGoals").addEventListener("click", () => {
  [["goalCalories", "calories"], ["goalProtein", "protein"], ["goalCarbs", "carbs"], ["goalFat", "fat"], ["goalFiber", "fiber"]].forEach(([id, key]) => { state.nutritionGoals[key] = Math.max(0, Number($(id).value) || 0); });
  state.micronutrientGoals = readMicronutrientFields("microGoal-");
  saveState(); renderNutrition(); toast("บันทึกเป้าหมายสารอาหารแล้ว");
});

function renderCustomFoods() {
  $("customFoodList").innerHTML = state.customFoods.length ? state.customFoods.map((food, index) => `<div class="custom-food-item"><div><strong>${escapeHtml(food.name)}</strong>${food.basis} ${foodUnitLabels[food.unit]} = ${food.n[0]} kcal</div><button type="button" data-delete-food="${index}">ลบ</button></div>`).join("") : "";
  document.querySelectorAll("[data-delete-food]").forEach((button) => button.addEventListener("click", () => {
    state.customFoods.splice(Number(button.dataset.deleteFood), 1); saveState(); renderCustomFoods(); renderMealPickers(); renderNutrition();
  }));
}

let selectedFoodCategory = "ทั้งหมด";
let showingHiddenFoods = false;
function renderFoodLibrary() {
  const foods = showingHiddenFoods ? allFoodDatabase().filter((food) => state.hiddenFoods.includes(food.name)) : activeFoodDatabase();
  $("hiddenFoodCount").textContent = state.hiddenFoods.length;
  $("toggleHiddenFoods").classList.toggle("active", showingHiddenFoods);
  $("toggleHiddenFoods").firstChild.textContent = showingHiddenFoods ? "กลับคลังอาหาร " : "รายการที่ซ่อน ";
  const categories = ["ทั้งหมด", ...new Set(foods.map(foodCategory))];
  if (!categories.includes(selectedFoodCategory)) selectedFoodCategory = "ทั้งหมด";
  $("foodLibraryCategories").innerHTML = categories.map((category) => `<button type="button" class="${category === selectedFoodCategory ? "active" : ""}" data-food-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join("");
  document.querySelectorAll("[data-food-category]").forEach((button) => button.addEventListener("click", () => { selectedFoodCategory = button.dataset.foodCategory; renderFoodLibrary(); }));
  const query = $("foodLibrarySearch").value.trim().toLowerCase();
  const visible = foods.filter((food) => (selectedFoodCategory === "ทั้งหมด" || foodCategory(food) === selectedFoodCategory) && food.name.toLowerCase().includes(query));
  $("foodLibraryList").innerHTML = visible.length ? visible.map((food) => `<article class="library-food"><div><span>${escapeHtml(foodCategory(food))}${food.overridden ? " · ปรับแล้ว" : ""}</span><strong>${escapeHtml(food.name)}</strong><small>ต่อ ${food.basis} ${foodUnitLabels[food.unit]} · ${food.n[0]} kcal · โปรตีน ${food.n[1]} ก.</small></div><div><button type="button" data-library-info="${encodeURIComponent(food.name)}">ดูครบ</button><button type="button" data-library-edit="${encodeURIComponent(food.name)}">แก้ไข</button>${food.overridden ? `<button type="button" data-library-reset="${encodeURIComponent(food.name)}">ค่าเดิม</button>` : ""}<button class="${showingHiddenFoods ? "restore-library-food" : "delete-library-food"}" type="button" ${showingHiddenFoods ? "data-library-restore" : "data-library-delete"}="${encodeURIComponent(food.name)}">${showingHiddenFoods ? "นำกลับ" : food.custom ? "ลบ" : "ซ่อน"}</button></div></article>`).join("") : `<p class="meal-empty">${showingHiddenFoods ? "ไม่มีรายการที่ซ่อน" : "ไม่พบอาหารในหมวดนี้"}</p>`;
  document.querySelectorAll("[data-library-info]").forEach((button) => button.addEventListener("click", () => { const food = foodByName(decodeURIComponent(button.dataset.libraryInfo)); showNutritionInfo({ name: food.name, amount: food.basis }, food); }));
  document.querySelectorAll("[data-library-edit]").forEach((button) => button.addEventListener("click", () => { const food = foodByName(decodeURIComponent(button.dataset.libraryEdit)); $("foodLibraryDialog").close(); editFood(food); }));
  document.querySelectorAll("[data-library-reset]").forEach((button) => button.addEventListener("click", () => {
    const name = decodeURIComponent(button.dataset.libraryReset); delete state.foodOverrides[name];
    saveState(); renderMealPickers(); renderFoodLibrary(); renderNutrition(); toast(`คืนค่าเดิมของ ${name} แล้ว`);
  }));
  document.querySelectorAll("[data-library-restore]").forEach((button) => button.addEventListener("click", () => {
    const name = decodeURIComponent(button.dataset.libraryRestore);
    state.hiddenFoods = state.hiddenFoods.filter((foodName) => foodName !== name);
    saveState(); renderMealPickers(); renderFoodLibrary(); renderNutrition(); toast(`นำ ${name} กลับมาแล้ว`);
  }));
  document.querySelectorAll("[data-library-delete]").forEach((button) => button.addEventListener("click", () => {
    const name = decodeURIComponent(button.dataset.libraryDelete); const customIndex = state.customFoods.findIndex((food) => food.name === name);
    if (!confirm(`${customIndex >= 0 ? "ลบ" : "ซ่อน"} ${name} จากคลังอาหาร?`)) return;
    if (customIndex >= 0) state.customFoods.splice(customIndex, 1); else if (!state.hiddenFoods.includes(name)) state.hiddenFoods.push(name);
    saveState(); renderCustomFoods(); renderMealPickers(); renderFoodLibrary(); renderNutrition();
  }));
}

$("openFoodLibrary").addEventListener("click", () => { renderFoodLibrary(); $("foodLibraryDialog").showModal(); });
$("foodLibrarySearch").addEventListener("input", renderFoodLibrary);
$("toggleHiddenFoods").addEventListener("click", () => { showingHiddenFoods = !showingHiddenFoods; selectedFoodCategory = "ทั้งหมด"; renderFoodLibrary(); });
$("libraryAddFood").addEventListener("click", () => { $("foodLibraryDialog").close(); openCustomFoodEditor(); });

$("customFoodForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("customFoodName").value.trim(); const basis = Number($("customFoodAmount").value); const calories = Number($("customFoodCalories").value);
  if (!name || !Number.isFinite(basis) || basis <= 0 || !Number.isFinite(calories) || calories < 0) { toast("กรุณาใส่ชื่อ ปริมาณ และ kcal ให้ถูกต้อง"); return; }
  const nutrientValue = (id) => { const value = Number($(id).value); return Number.isFinite(value) && value >= 0 ? value : 0; };
  const food = { name, basis, unit: $("customFoodUnit").value, n: [calories, nutrientValue("customFoodProtein"), nutrientValue("customFoodCarbs"), nutrientValue("customFoodFat"), nutrientValue("customFoodFiber")], m: readMicronutrientFields("customFoodMicro-") };
  const builtIn = editingFoodOriginalName && builtInFoodDatabase.some((item) => item.name === editingFoodOriginalName);
  const existing = state.customFoods.findIndex((item) => item.name.toLowerCase() === (editingFoodOriginalName || name).toLowerCase());
  if (builtIn) state.foodOverrides[editingFoodOriginalName] = { basis: food.basis, unit: food.unit, n: food.n, m: food.m };
  else if (existing >= 0) state.customFoods[existing] = food;
  else state.customFoods.push(food);
  saveState(); renderCustomFoods(); renderMealPickers(); renderNutrition(); event.target.reset();
  if (customFoodTargetMeal) {
    const select = $(`food-${customFoodTargetMeal}`);
    select.value = `food:${encodeURIComponent(food.name)}`;
    updateMealPicker(customFoodTargetMeal);
  }
  const wasEditing = Boolean(editingFoodOriginalName);
  $("customFoodDialog").close(); customFoodTargetMeal = null; editingFoodOriginalName = null; $("customFoodName").disabled = false;
  toast(wasEditing ? "บันทึกค่าสารอาหารที่แก้ไขแล้ว" : "เพิ่มอาหารของฉันแล้ว");
});

function syncTodaySupplements() {
  state.supplements.forEach((supplement) => {
    if (!day.supplements.some((entry) => entry.id === supplement.id)) day.supplements.push({ id: supplement.id, taken: false, amount: 1 });
  });
  day.supplements = day.supplements.filter((entry) => state.supplements.some((supplement) => supplement.id === entry.id));
}

function renderSupplements() {
  syncTodaySupplements();
  $("supplementTodayList").innerHTML = state.supplements.length ? state.supplements.map((supplement) => {
    const entry = day.supplements.find((item) => item.id === supplement.id);
    return `<div class="supplement-today"><label><input type="checkbox" data-supplement-taken="${supplement.id}" ${entry?.taken ? "checked" : ""}><span><strong>${escapeHtml(supplement.name)}</strong><small>วันนี้รับประทาน</small></span></label><div><input aria-label="จำนวน ${escapeHtml(supplement.name)}" data-supplement-amount="${supplement.id}" type="number" min=".25" step=".25" value="${entry?.amount || 1}"><span>${escapeHtml(supplement.unit)}</span></div></div>`;
  }).join("") : `<p class="meal-empty">ยังไม่มีอาหารเสริม กด “จัดการรายการ” เพื่อเพิ่มจากฉลาก</p>`;
  $("supplementLibraryList").innerHTML = state.supplements.length ? state.supplements.map((supplement) => {
    const nutrients = micronutrients.filter(({ key }) => Number(supplement.m?.[key]) > 0).map(({ key, label, unit }) => `${label} ${supplement.m[key]} ${unit}`).join(" · ");
    return `<div class="custom-food-item"><div><strong>${escapeHtml(supplement.name)}</strong><span>ต่อ 1 ${escapeHtml(supplement.unit)} · ${escapeHtml(nutrients || "ยังไม่มีค่าสารอาหาร")}</span></div><button type="button" data-delete-supplement="${supplement.id}">ลบ</button></div>`;
  }).join("") : "";
  document.querySelectorAll("[data-supplement-taken]").forEach((input) => input.addEventListener("change", () => {
    const entry = day.supplements.find((item) => item.id === input.dataset.supplementTaken); entry.taken = input.checked; saveState(); renderNutrition();
  }));
  document.querySelectorAll("[data-supplement-amount]").forEach((input) => input.addEventListener("change", () => {
    const entry = day.supplements.find((item) => item.id === input.dataset.supplementAmount); entry.amount = Math.max(.25, Number(input.value) || 1); saveState(); renderNutrition();
  }));
  document.querySelectorAll("[data-delete-supplement]").forEach((button) => button.addEventListener("click", () => {
    if (!confirm("ลบอาหารเสริมรายการนี้?")) return;
    state.supplements = state.supplements.filter((item) => item.id !== button.dataset.deleteSupplement); syncTodaySupplements(); saveState(); renderSupplements(); renderNutrition();
  }));
}

$("openSupplementDialog").addEventListener("click", () => { renderSupplements(); $("supplementDialog").showModal(); });
$("supplementForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("supplementName").value.trim(); const unit = $("supplementUnit").value.trim();
  if (!name || !unit) { toast("กรุณาใส่ชื่อและหน่วยรับประทาน"); return; }
  state.supplements.push({ id: `supplement-${Date.now()}`, name, unit, m: readMicronutrientFields("supplementMicro-") });
  event.target.reset(); $("supplementUnit").value = "เม็ด"; $("supplementMicroFields").innerHTML = micronutrientFields("supplementMicro-");
  syncTodaySupplements(); saveState(); renderSupplements(); renderNutrition(); toast("เพิ่มอาหารเสริมแล้ว");
});
renderSupplements();

const baselineMetrics = [
  ["น้ำหนักตั้งต้น", "85 กก.", "เป้าหมาย 81–82"], ["Fasting glucose", "108", "ติดตามตามนัด"], ["HbA1c", "ยังไม่บันทึก", "รอตรวจ"],
  ["Triglyceride", "199", "ติดตาม"], ["HDL", "57", "บันทึกตั้งต้น"], ["LDL", "140", "ติดตาม"], ["AST", "57", "ติดตาม"], ["ALT", "104", "ติดตาม"],
  ["Uric acid", "8.4", "ติดตาม"], ["Creatinine", "0.87", "บันทึกตั้งต้น"], ["eGFR", "110", "บันทึกตั้งต้น"], ["Platelet", "228,000", "ยืนยันจากใบตรวจ"],
  ["Urine bilirubin", "+1", "ติดตาม"], ["Hepatitis", "Non-reactive", "บันทึกตั้งต้น"],
];
$("metrics").innerHTML = baselineMetrics.map(([name, value, note]) => `<div class="metric"><small>${name}</small><b>${value}</b><em>${note}</em></div>`).join("");

const medicalItems = ["ตรวจ HbA1c", "ติดตาม AST / ALT / GGT / ALP / Bilirubin", "ติดตาม Lipid profile", "ติดตาม Uric acid", "สอบถามเรื่อง Ultrasound ตับ/ช่องท้อง", "ทบทวนการใช้งาน CPAP และอาการหลังตื่น"];
$("medical").innerHTML = medicalItems.map((item, index) => `<label class="check"><input type="checkbox" data-medical="${index}" ${state.med[index] ? "checked" : ""}><span><b>${item}</b></span></label>`).join("");
document.querySelectorAll("[data-medical]").forEach((input) => input.addEventListener("change", () => { state.med[input.dataset.medical] = input.checked; saveState(); }));

const workoutExercises = [
  { name: "Wall / Incline Push-up", goal: "8–12 ครั้ง", target: 12, unit: "ครั้ง", timed: false },
  { name: "Chair Squat", goal: "10 ครั้ง", target: 10, unit: "ครั้ง", timed: false },
  { name: "Dumbbell Row", goal: "10–12 ครั้งต่อข้าง", target: 12, unit: "ครั้ง", timed: false },
  { name: "Dumbbell Romanian Deadlift", goal: "10 ครั้ง", target: 10, unit: "ครั้ง", timed: false },
  { name: "Dumbbell Shoulder Press", goal: "8–10 ครั้ง", target: 10, unit: "ครั้ง", timed: false },
  { name: "Knee Plank", goal: "20 วินาที", target: 20, unit: "วินาที", timed: true },
];
const coach = { exercise: 0, set: 1, count: 0, cadenceTimer: null, cadenceTick: 0, restTimer: null, pending: null };

function beep(frequency = 660) {
  try {
    beep.context ??= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = beep.context.createOscillator(); const gain = beep.context.createGain();
    oscillator.frequency.value = frequency; gain.gain.value = .035; oscillator.connect(gain); gain.connect(beep.context.destination); oscillator.start(); oscillator.stop(beep.context.currentTime + .07);
  } catch { /* Sound is optional. */ }
}

function renderCoach() {
  const exercise = workoutExercises[coach.exercise];
  $("workoutStep").textContent = `ท่าที่ ${coach.exercise + 1} จาก ${workoutExercises.length}`;
  $("exerciseName").textContent = exercise.name; $("exerciseGoal").textContent = `เซต ${coach.set} จาก 3 · เป้าหมาย ${exercise.goal}`;
  $("repCount").textContent = coach.count; $("repUnit").textContent = exercise.unit;
  $("setDots").innerHTML = [1, 2, 3].map((set) => `<i class="${set < coach.set ? "done" : set === coach.set ? "current" : ""}"></i>`).join("");
}

function stopCadence() {
  clearInterval(coach.cadenceTimer); coach.cadenceTimer = null; coach.cadenceTick = 0;
  $("cadenceButton").textContent = "เริ่มจังหวะอัตโนมัติ";
}

function toggleCadence() {
  if (coach.cadenceTimer) { stopCadence(); $("cadencePhase").textContent = "หยุดชั่วคราว"; return; }
  const exercise = workoutExercises[coach.exercise];
  $("cadenceButton").textContent = "หยุดจังหวะ"; beep();
  coach.cadenceTimer = setInterval(() => {
    if (exercise.timed) {
      coach.count += 1; $("cadencePhase").textContent = "เกร็งลำตัวและหายใจตามปกติ"; beep(coach.count === exercise.target ? 880 : 520);
    } else {
      coach.cadenceTick = (coach.cadenceTick + 1) % 3;
      $("cadencePhase").textContent = coach.cadenceTick === 1 ? "ลงช้า ๆ" : coach.cadenceTick === 2 ? "คุมจังหวะ" : "ดันกลับขึ้น";
      if (coach.cadenceTick === 0) { coach.count += 1; beep(); }
    }
    if (coach.count >= exercise.target) { stopCadence(); $("cadencePhase").textContent = "ครบเป้าหมายแล้ว"; }
    renderCoach();
  }, 1000);
}

function finishRest() {
  clearInterval(coach.restTimer); coach.restTimer = null; $("restPanel").classList.add("hidden");
  if (coach.pending) { coach.exercise = coach.pending.exercise; coach.set = coach.pending.set; coach.count = 0; coach.pending = null; renderCoach(); $("cadencePhase").textContent = "พร้อมเมื่อคุณพร้อม"; }
}

function startRest() {
  let remaining = 75; $("restTime").textContent = remaining; $("restPanel").classList.remove("hidden");
  coach.restTimer = setInterval(() => { remaining -= 1; $("restTime").textContent = remaining; if (remaining <= 3 && remaining > 0) beep(760); if (remaining <= 0) { beep(920); finishRest(); } }, 1000);
}

function finishSet() {
  stopCadence();
  if (coach.set < 3) coach.pending = { exercise: coach.exercise, set: coach.set + 1 };
  else if (coach.exercise < workoutExercises.length - 1) coach.pending = { exercise: coach.exercise + 1, set: 1 };
  else {
    day.workoutCompleted = true; day.exercise = true; saveState(); updateDailyProgress();
    $("cadencePhase").textContent = "ฝึกครบทุกท่าแล้ว เยี่ยมมาก"; $("finishSet").disabled = true; toast("บันทึก Full Body สำเร็จแล้ว"); return;
  }
  startRest();
}

$("startWorkout").addEventListener("click", () => { Object.assign(coach, { exercise: 0, set: 1, count: 0, pending: null }); $("finishSet").disabled = false; $("workoutCoach").classList.remove("hidden"); renderCoach(); $("workoutCoach").scrollIntoView({ behavior: "smooth", block: "start" }); });
$("closeWorkout").addEventListener("click", () => { stopCadence(); clearInterval(coach.restTimer); $("workoutCoach").classList.add("hidden"); });
$("cadenceButton").addEventListener("click", toggleCadence);
$("plusRep").addEventListener("click", () => { coach.count += 1; renderCoach(); beep(); });
$("minusRep").addEventListener("click", () => { coach.count = Math.max(0, coach.count - 1); renderCoach(); });
$("finishSet").addEventListener("click", finishSet); $("skipRest").addEventListener("click", finishRest);

function drawWeightChart() {
  const canvas = $("chart");
  const entries = Object.entries(state.days).sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, value: Number(values.weight) })).filter((item) => Number.isFinite(item.value) && item.value > 0).slice(-14);
  const empty = $("chartEmpty");
  if (entries.length < 2) { canvas.hidden = true; empty.hidden = false; return; }
  canvas.hidden = false; empty.hidden = true;
  const ratio = window.devicePixelRatio || 1; const width = canvas.clientWidth; const height = 180;
  canvas.width = width * ratio; canvas.height = height * ratio; const ctx = canvas.getContext("2d"); ctx.scale(ratio, ratio);
  const values = entries.map((item) => item.value); const min = Math.min(...values) - .5; const max = Math.max(...values) + .5;
  const point = (value, index) => ({ x: 18 + (index * (width - 36)) / (entries.length - 1), y: height - 28 - ((value - min) / (max - min || 1)) * (height - 56) });
  ctx.strokeStyle = "#dfe7e3"; ctx.lineWidth = 1; [0, 1, 2].forEach((line) => { const y = 24 + line * 58; ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(width - 12, y); ctx.stroke(); });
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
function toast(message) { const element = $("toast"); element.textContent = message; element.classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => element.classList.remove("show"), 1900); }

$("export").addEventListener("click", () => { const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `pop-of-health-${dayKey}.json`; link.click(); URL.revokeObjectURL(link.href); });
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (event) => {
  const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader();
  reader.onload = () => { try { const imported = JSON.parse(reader.result); if (!imported || typeof imported !== "object" || typeof imported.days !== "object") throw new Error("Invalid backup"); localStorage.setItem(STORAGE_KEY, JSON.stringify(imported)); location.reload(); } catch { toast("ไฟล์สำรองไม่ถูกต้อง"); } };
  reader.readAsText(file);
});
$("wipe").addEventListener("click", () => { if (confirm("ลบข้อมูลสุขภาพทั้งหมดจากอุปกรณ์นี้? การดำเนินการนี้ย้อนกลับไม่ได้")) { [STORAGE_KEY, ...PREVIOUS_KEYS].forEach((key) => localStorage.removeItem(key)); location.reload(); } });

let installPrompt;
window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); installPrompt = event; $("install").classList.remove("hidden"); });
$("install").addEventListener("click", async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $("install").classList.add("hidden"); });
window.addEventListener("appinstalled", () => toast("ติดตั้ง Pop of Health แล้ว"));
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Service worker registration failed", error)));
document.addEventListener("visibilitychange", () => { if (!document.hidden && localDateKey(new Date()) !== dayKey) location.reload(); });
window.addEventListener("resize", drawWeightChart);

renderSleepSummary(); renderWatchSleep(); renderCustomFoods(); renderMealPickers(); renderNutrition(); updateSummary(); updateDailyProgress(); drawWeightChart();
