package com.popofhealth.app

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.round
import kotlin.reflect.KClass

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var healthClient: HealthConnectClient? = null

    private val sleepPermissions = setOf(
        HealthPermission.getReadPermission(SleepSessionRecord::class),
    )

    private val activityPermissions = setOf(
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
    )
    private var pendingMode = "activity"
    private var pendingPermissions: Set<String> = emptySet()

    private val permissionLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted ->
        val missing = pendingPermissions - granted
        if (missing.isEmpty()) {
            syncHealthData(pendingMode)
        } else {
            val label = if (pendingMode == "sleep") "การนอน" else "การออกกำลังกาย ระยะทาง แคลอรี ชีพจร และจำนวนก้าว"
            sendError("ยังไม่ได้อนุญาตข้อมูล $label กรุณาเปิด Health Connect > สิทธิ์ของแอป > Pop of Health แล้วเปิดสิทธิ์ที่เกี่ยวข้อง")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportZoom(false)
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    return request.url.host != "choksayamkleaw-cmyk.github.io"
                }
            }
            addJavascriptInterface(HealthBridge(), "PopHealthAndroid")
            loadUrl("https://choksayamkleaw-cmyk.github.io/Pop-of-Health/?app=android-health-connect-v3")
        }
        setContentView(webView)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    inner class HealthBridge {
        @JavascriptInterface
        fun requestPermissionsAndSync() = runOnUiThread { prepareHealthConnect("activity") }

        @JavascriptInterface
        fun requestPermissionsAndSyncMode(mode: String) = runOnUiThread { prepareHealthConnect(mode) }
    }

    private fun prepareHealthConnect(mode: String) {
        val status = HealthConnectClient.getSdkStatus(this)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            sendError("Health Connect ยังไม่พร้อมใช้งานบนเครื่องนี้")
            return
        }
        val client = HealthConnectClient.getOrCreate(this)
        healthClient = client
        pendingMode = if (mode == "sleep") "sleep" else "activity"
        pendingPermissions = if (pendingMode == "sleep") sleepPermissions else activityPermissions
        lifecycleScope.launch {
            val granted = client.permissionController.getGrantedPermissions()
            if (granted.containsAll(pendingPermissions)) syncHealthData(pendingMode) else permissionLauncher.launch(pendingPermissions)
        }
    }

    private fun syncHealthData(mode: String) {
        val client = healthClient ?: HealthConnectClient.getOrCreate(this).also { healthClient = it }
        lifecycleScope.launch {
            try {
                val now = Instant.now()
                val sleepStart = now.minus(Duration.ofHours(48))
                val todayStart = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant()
                val payload = JSONObject()
                    .put("source", "Mi Fitness · Health Connect")
                    .put("mode", mode)

                if (mode == "sleep") {
                    val sleep = read(client, SleepSessionRecord::class, sleepStart, now).maxByOrNull { it.endTime }
                    sleep?.let {
                        payload.put("sleep", JSONObject()
                            .put("start", formatTime(it.startTime))
                            .put("end", formatTime(it.endTime))
                            .put("minutes", Duration.between(it.startTime, it.endTime).toMinutes()))
                    }
                } else {
                    val exerciseDeferred = async { read(client, ExerciseSessionRecord::class, todayStart, now) }
                    val distanceDeferred = async { read(client, DistanceRecord::class, todayStart, now) }
                    val caloriesDeferred = async { read(client, ActiveCaloriesBurnedRecord::class, todayStart, now) }
                    val heartDeferred = async { read(client, HeartRateRecord::class, todayStart, now) }
                    val stepsDeferred = async { read(client, StepsRecord::class, todayStart, now) }
                    val exercises = exerciseDeferred.await().sortedBy { it.startTime }
                    val distances = distanceDeferred.await()
                    val calories = caloriesDeferred.await()
                    val heartRates = heartDeferred.await()
                    val steps = stepsDeferred.await()

                    val activities = JSONArray()
                    exercises.forEach {
                        val selectedType = selectedWorkoutType(it.exerciseType, it.title) ?: return@forEach
                        val minutes = Duration.between(it.startTime, it.endTime).toMinutes()
                        val distanceKm = distances.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.distance.inKilometers }
                        val activeKcal = calories.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.energy.inKilocalories }
                        val bpmSamples = heartRates.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.flatMap { record -> record.samples }
                        val workoutSteps = steps.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.count }
                        val pace = if (distanceKm > 0 && minutes > 0) pace(minutes.toDouble(), distanceKm) else ""
                        activities.put(JSONObject()
                            .put("id", "${it.startTime.toEpochMilli()}-${it.endTime.toEpochMilli()}-${it.exerciseType}")
                            .put("type", selectedType)
                            .put("title", it.title ?: selectedType)
                            .put("start", formatTime(it.startTime))
                            .put("end", formatTime(it.endTime))
                            .put("rawType", it.exerciseType)
                            .put("distanceKm", round2(distanceKm))
                            .put("minutes", minutes)
                            .put("activeCalories", round1(activeKcal))
                            .put("avgBpm", if (bpmSamples.isEmpty()) 0 else round1(bpmSamples.map { sample -> sample.beatsPerMinute }.average()))
                            .put("steps", workoutSteps)
                            .put("pace", pace))
                    }
                    payload.put("activities", activities)
                }
                sendPayload(payload)
            } catch (error: Exception) {
                sendError("อ่าน Health Connect ไม่สำเร็จ: ${error.localizedMessage ?: "ไม่ทราบสาเหตุ"}")
            }
        }
    }

    private suspend fun <T : androidx.health.connect.client.records.Record> read(
        client: HealthConnectClient,
        recordClass: KClass<T>,
        start: Instant,
        end: Instant,
    ): List<T> = client.readRecords(
        ReadRecordsRequest(recordClass, TimeRangeFilter.between(start, end), ascendingOrder = false)
    ).records

    private fun overlaps(start: Instant, end: Instant, rangeStart: Instant, rangeEnd: Instant) =
        start < rangeEnd && end > rangeStart

    private fun formatTime(instant: Instant): String = instant.atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"))

    private fun inferActivityType(title: String?): String = when {
        title?.contains("run", true) == true || title?.contains("วิ่ง") == true -> "วิ่ง"
        title?.contains("walk", true) == true || title?.contains("เดิน") == true -> "เดิน"
        else -> "เดิน"
    }

    private fun selectedWorkoutType(exerciseType: Int, title: String?): String? {
        val name = title.orEmpty().lowercase()
        val fromTitle = when {
            name.contains("hiit") || name.contains("high intensity") -> "HIIT"
            name.contains("yoga") || name.contains("โยคะ") -> "โยคะ"
            name.contains("outdoor running") || name.contains("running") || name.contains("วิ่ง") -> "วิ่งกลางแจ้ง"
            name.contains("walking") || name == "walk" || name.contains("เดิน") -> "เดิน"
            name.contains("jump rope") || name.contains("skipping") || name.contains("กระโดดเชือก") -> "กระโดดเชือก"
            name.contains("pool swimming") || name.contains("swimming pool") || name.contains("ว่ายน้ำ") -> "ว่ายน้ำในสระ"
            name.contains("stair climbing") || name.contains("ขึ้นบันได") -> "ขึ้นบันได"
            name.contains("flexibility") || name.contains("ความยืดหยุ่น") -> "ฝึกความยืดหยุ่น"
            name.contains("stretching") || name.contains("ยืดเหยียด") -> "ยืดเหยียด"
            name.contains("functional training") || name.contains("ฝึกฟังก์ชัน") -> "ฝึกฟังก์ชัน"
            name.contains("aerobics") || name.contains("แอโรบิก") -> "แอโรบิก"
            name.contains("strength") || name.contains("เวท") -> "เวทเทรนนิ่ง"
            name.contains("soccer") || name.contains("football") || name.contains("ฟุตบอล") -> "ฟุตบอล"
            name.contains("table tennis") || name.contains("ping pong") || name.contains("ปิงปอง") -> "ปิงปอง"
            else -> null
        }
        if (fromTitle != null) return fromTitle

        return when (exerciseType) {
            ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "HIIT"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "โยคะ"
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "เดิน"
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "วิ่งกลางแจ้ง"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "ว่ายน้ำในสระ"
            ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING -> "ขึ้นบันได"
            ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING -> "ยืดเหยียด"
            ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "ฝึกฟังก์ชัน"
            ExerciseSessionRecord.EXERCISE_TYPE_EXERCISE_CLASS -> "แอโรบิก"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "เวทเทรนนิ่ง"
            ExerciseSessionRecord.EXERCISE_TYPE_SOCCER -> "ฟุตบอล"
            ExerciseSessionRecord.EXERCISE_TYPE_TABLE_TENNIS -> "ปิงปอง"
            else -> null
        }
    }

    private fun pace(minutes: Double, km: Double): String {
        val value = minutes / km
        val whole = value.toInt()
        val seconds = ((value - whole) * 60).toInt().coerceIn(0, 59)
        return "%d:%02d".format(whole, seconds)
    }

    private fun round1(value: Double) = round(value * 10) / 10
    private fun round2(value: Double) = round(value * 100) / 100

    private fun sendPayload(payload: JSONObject) = runOnUiThread {
        val quoted = JSONObject.quote(payload.toString())
        webView.evaluateJavascript("window.PopHealthNative.receiveHealthData($quoted)", null)
    }

    private fun sendError(message: String) = runOnUiThread {
        webView.evaluateJavascript("window.PopHealthNative.healthConnectError(${JSONObject.quote(message)}, ${JSONObject.quote(pendingMode)})", null)
    }
}
