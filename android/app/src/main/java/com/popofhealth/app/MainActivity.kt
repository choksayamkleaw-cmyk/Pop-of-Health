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
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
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

    private val permissions = setOf(
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(OxygenSaturationRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
    )

    private val permissionLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted ->
        if (granted.containsAll(permissions)) syncHealthData()
        else sendError("ยังไม่ได้อนุญาตข้อมูล Health Connect ที่จำเป็น")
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
            loadUrl("https://choksayamkleaw-cmyk.github.io/Pop-of-Health/?app=android-health-connect-v1")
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
        fun requestPermissionsAndSync() = runOnUiThread { prepareHealthConnect() }
    }

    private fun prepareHealthConnect() {
        val status = HealthConnectClient.getSdkStatus(this)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            sendError("Health Connect ยังไม่พร้อมใช้งานบนเครื่องนี้")
            return
        }
        val client = HealthConnectClient.getOrCreate(this)
        healthClient = client
        lifecycleScope.launch {
            val granted = client.permissionController.getGrantedPermissions()
            if (granted.containsAll(permissions)) syncHealthData() else permissionLauncher.launch(permissions)
        }
    }

    private fun syncHealthData() {
        val client = healthClient ?: HealthConnectClient.getOrCreate(this).also { healthClient = it }
        lifecycleScope.launch {
            try {
                val now = Instant.now()
                val sleepStart = now.minus(Duration.ofHours(48))
                val todayStart = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant()
                val sleepDeferred = async { read(client, SleepSessionRecord::class, sleepStart, now) }
                val exerciseDeferred = async { read(client, ExerciseSessionRecord::class, todayStart, now) }
                val distanceDeferred = async { read(client, DistanceRecord::class, todayStart, now) }
                val caloriesDeferred = async { read(client, ActiveCaloriesBurnedRecord::class, todayStart, now) }
                val heartDeferred = async { read(client, HeartRateRecord::class, todayStart, now) }
                val oxygenDeferred = async { read(client, OxygenSaturationRecord::class, todayStart, now) }
                val stepsDeferred = async { read(client, StepsRecord::class, todayStart, now) }

                val sleep = sleepDeferred.await().maxByOrNull { it.endTime }
                val exercise = exerciseDeferred.await().maxByOrNull { it.endTime }
                val distances = distanceDeferred.await()
                val calories = caloriesDeferred.await()
                val heartRates = heartDeferred.await()
                val oxygen = oxygenDeferred.await()
                val steps = stepsDeferred.await()

                val payload = JSONObject().put("source", "Mi Fitness · Health Connect")
                sleep?.let {
                    payload.put("sleep", JSONObject()
                        .put("start", formatTime(it.startTime))
                        .put("end", formatTime(it.endTime))
                        .put("minutes", Duration.between(it.startTime, it.endTime).toMinutes()))
                }
                exercise?.let {
                    val minutes = Duration.between(it.startTime, it.endTime).toMinutes()
                    val distanceKm = distances.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.distance.inKilometers }
                    val activeKcal = calories.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.energy.inKilocalories }
                    val bpmSamples = heartRates.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.flatMap { record -> record.samples }
                    val workoutSteps = steps.filter { record -> overlaps(record.startTime, record.endTime, it.startTime, it.endTime) }.sumOf { record -> record.count }
                    val pace = if (distanceKm > 0 && minutes > 0) pace(minutes.toDouble(), distanceKm) else ""
                    payload.put("activity", JSONObject()
                        .put("type", inferActivityType(it.title))
                        .put("distanceKm", round2(distanceKm))
                        .put("minutes", minutes)
                        .put("activeCalories", round1(activeKcal))
                        .put("avgBpm", if (bpmSamples.isEmpty()) 0 else round1(bpmSamples.map { sample -> sample.beatsPerMinute }.average()))
                        .put("steps", workoutSteps)
                        .put("pace", pace))
                }
                val oxygenValues = oxygen.map { it.percentage.value }
                payload.put("vitals", JSONObject()
                    .put("stepsToday", steps.sumOf { it.count })
                    .put("oxygenAverage", if (oxygenValues.isEmpty()) 0 else round1(oxygenValues.average())))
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
        webView.evaluateJavascript("window.PopHealthNative.healthConnectError(${JSONObject.quote(message)})", null)
    }
}
