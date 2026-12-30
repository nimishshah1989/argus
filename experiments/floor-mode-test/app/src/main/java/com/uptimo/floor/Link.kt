package com.uptimo.floor

import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

/**
 * The phone half of the Uptimo link (contract v1, /api/v1/floor/phone/...).
 * Events are queued in a file on the phone and sent in batches; nothing is lost without network.
 * No app names and no location are ever sent.
 */
object Link {
    private val io = Executors.newSingleThreadExecutor()
    private val lock = Any()
    private const val MAX_BATCH = 500
    private const val MAX_QUEUE = 5000

    /** Result of reading a scanned "UPTIMO-PAIR:<base url>:<code>" text, or null if it isn't one. */
    data class PairQr(val baseUrl: String, val code: String)

    /** Server used when a worker types just the 12-character code (test build: the demo). */
    const val DEFAULT_SERVER = "https://demo.uptimo.parallaxindia.com"

    /** A typed link code: the full QR text, or only the 12 characters (spaces and dashes ignored). */
    fun parseTypedCode(text: String, server: String): PairQr? {
        parsePairQr(text.trim())?.let { return it }
        val code = text.uppercase().filter { it.isLetterOrDigit() }
        return if (Regex("[A-Z2-9]{12}").matches(code)) PairQr(server.ifBlank { DEFAULT_SERVER }.trimEnd('/'), code) else null
    }

    fun parsePairQr(text: String): PairQr? {
        if (!text.startsWith("UPTIMO-PAIR:")) return null
        val rest = text.removePrefix("UPTIMO-PAIR:")
        val i = rest.lastIndexOf(':')
        if (i <= 0) return null
        val base = rest.substring(0, i).trimEnd('/')
        val code = rest.substring(i + 1)
        if (!base.startsWith("https://") || !Regex("[A-Z2-9]{12}").matches(code)) return null
        return PairQr(base, code)
    }

    // ---- Event queue ----

    private fun queueFile(c: Context) = File(c.filesDir, "events.jsonl")

    /** Records an event for Uptimo. Safe to call from any thread; sending happens in the background. */
    fun record(c: Context, type: String, data: JSONObject = JSONObject()) {
        val p = Prefs(c)
        val ev = JSONObject()
            .put("id", UUID.randomUUID().toString())
            .put("type", type)
            .put("atPhone", iso(System.currentTimeMillis()))
            .put("elapsedMs", SystemClock.elapsedRealtime())
            .put("bootId", bootId(c))
            .put("data", data)
        synchronized(lock) {
            val f = queueFile(c)
            f.appendText(ev.toString() + "\n")
            // Never let a phone that is offline for weeks fill its storage: keep the newest.
            if (f.length() > 2_000_000) {
                val lines = f.readLines().takeLast(MAX_QUEUE)
                f.writeText(lines.joinToString("\n", postfix = "\n"))
            }
        }
        if (p.deviceToken.isNotEmpty()) sendSoon(c)
    }

    fun pending(c: Context): Int = synchronized(lock) {
        val f = queueFile(c); if (!f.exists()) 0 else f.readLines().count { it.isNotBlank() }
    }

    /** A fresh id per boot, so the server can order events even if the phone clock moves. */
    private fun bootId(c: Context): String {
        val p = Prefs(c)
        val bootAt = System.currentTimeMillis() - SystemClock.elapsedRealtime()
        // A boot moves bootAt by far more than clock drift; a small change keeps the same id.
        if (p.bootId.isEmpty() || Math.abs(bootAt - p.bootAt) > 60_000) {
            p.bootId = UUID.randomUUID().toString(); p.bootAt = bootAt
        }
        return p.bootId
    }

    fun heartbeat(c: Context, mode: String) {
        val bm = c.getSystemService(BatteryManager::class.java)
        val battery = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        val charging = bm?.isCharging ?: false
        record(c, "heartbeat", JSONObject().put("battery", battery.coerceIn(0, 100)).put("charging", charging)
            .put("network", network(c)).put("mode", mode).put("appVersion", BuildConfig.VERSION_NAME))
    }

    private fun network(c: Context): String = try { networkKind(c) } catch (e: RuntimeException) { "none" }

    private fun networkKind(c: Context): String {
        val cm = c.getSystemService(android.net.ConnectivityManager::class.java) ?: return "none"
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return "none"
        return when {
            caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
            else -> "none"
        }
    }

    // ---- Network ----

    fun sendSoon(c: Context) { val app = c.applicationContext; io.execute { sendNow(app) } }

    /** Sends queued events, oldest first, 500 at a time. Returns false if the server can't be reached. */
    fun sendNow(c: Context): Boolean {
        val p = Prefs(c)
        if (p.deviceToken.isEmpty() || p.serverUrl.isEmpty()) return false
        while (true) {
            val batch = synchronized(lock) {
                val f = queueFile(c); if (!f.exists()) return true
                f.readLines().filter { it.isNotBlank() }.take(MAX_BATCH)
            }
            if (batch.isEmpty()) return true
            val body = JSONObject().put("events", JSONArray(batch.map { JSONObject(it) }))
            val r = call(p, "POST", "/api/v1/floor/phone/events", body) ?: return false
            when {
                r.first == 401 && isUnlinked(r.second) -> { unlinked(c); return false }
                r.first !in 200..299 -> return false
            }
            val reply = JSONObject(r.second)
            // Accepted, duplicate and rejected ids are all done with: drop the whole batch.
            synchronized(lock) {
                val f = queueFile(c)
                val sent = batch.map { JSONObject(it).getString("id") }.toSet()
                val rest = f.readLines().filter { it.isNotBlank() && JSONObject(it).optString("id") !in sent }
                f.writeText(if (rest.isEmpty()) "" else rest.joinToString("\n", postfix = "\n"))
            }
            p.lastSentAt = System.currentTimeMillis()
            val rejected = reply.optJSONArray("rejected")
            if (rejected != null && rejected.length() > 0) p.log("Uptimo refused ${rejected.length()} event(s), first: ${rejected.getJSONObject(0).optString("reason")}")
            if (reply.optInt("configVersion", p.configVersion) != p.configVersion) fetchConfig(c)
        }
    }

    /** Pairs this phone with a person in Uptimo. Returns null on success, else a message for the worker. */
    fun pair(c: Context, qr: PairQr): String? {
        val p = Prefs(c)
        val screens = c.getSystemService(android.hardware.display.DisplayManager::class.java)?.displays?.size ?: 1
        val body = JSONObject().put("code", qr.code).put("installId", p.installId)
            .put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("android", Build.VERSION.RELEASE)
            .put("appVersion", BuildConfig.VERSION_NAME).put("screens", screens)
        p.serverUrl = qr.baseUrl
        val r = call(p, "POST", "/api/v1/floor/phone/pair", body, auth = false)
            ?: return "Could not reach Uptimo. Check the internet and try again."
        if (r.first == 410) return "That link code has expired. Ask HR for a new one."
        if (r.first !in 200..299) return "That link code didn't work (${errorCode(r.second) ?: r.first}). Ask HR for a new one."
        val j = JSONObject(r.second)
        p.deviceToken = j.getString("deviceToken")
        p.personName = j.optJSONObject("person")?.optString("name") ?: ""
        applyConfig(c, j.getJSONObject("config"))
        p.log("Linked to Uptimo as ${p.personName}")
        sendSoon(c)
        return null
    }

    fun fetchConfig(c: Context): Boolean {
        val p = Prefs(c)
        val r = call(p, "GET", "/api/v1/floor/phone/config", null) ?: return false
        if (r.first == 401 && isUnlinked(r.second)) { unlinked(c); return false }
        if (r.first !in 200..299) return false
        applyConfig(c, JSONObject(r.second))
        return true
    }

    fun fetchConfigSoon(c: Context) { val app = c.applicationContext; io.execute { fetchConfig(app) } }

    /** Company settings from Uptimo replace the phone's own; the worker can't change them. */
    fun applyConfig(c: Context, j: JSONObject) {
        val p = Prefs(c)
        p.configVersion = j.optInt("configVersion", 0)
        j.optJSONObject("person")?.optString("name")?.let { if (it.isNotEmpty()) p.personName = it }
        j.optJSONObject("codes")?.let { codes ->
            p.canteenSecret = codes.getString("secret")
            p.previousSecret = if (codes.isNull("previousSecret")) "" else codes.optString("previousSecret")
            p.previousSecretUntil = parseIso(if (codes.isNull("previousValidUntil")) null else codes.optString("previousValidUntil"))
        }
        p.allowSms = j.optBoolean("allowSms", p.allowSms)
        p.cameraInUptimo = j.optBoolean("cameraInUptimo", p.cameraInUptimo)
        p.autoPhoneArea = j.optBoolean("autoPhoneArea", p.autoPhoneArea)
        j.optJSONArray("allowedPackages")?.let { a ->
            val extra = (0 until a.length()).map { a.getString(it) }
            p.allowText = (FloorRules.defaultAllow + extra).distinct().joinToString(", ")
        }
        j.optJSONArray("webHosts")?.let { a -> p.webHostsText = (0 until a.length()).joinToString(", ") { a.getString(it) } }
        p.breakMinutes = j.optInt("breakMinutes", p.breakMinutes)
        p.graceSeconds = j.optInt("graceSeconds", p.graceSeconds)
        p.rssiMin = j.optInt("rssiMin", p.rssiMin)
        p.heartbeatSeconds = j.optInt("heartbeatSeconds", 300)
        val shift = j.optJSONObject("shift")
        p.rosterStart = parseIso(shift?.optString("start"))
        p.rosterEnd = parseIso(shift?.optString("end"))
        val next = j.optJSONObject("nextShift")
        p.nextRosterStart = parseIso(next?.optString("start"))
        Roster.schedule(c)
    }

    private fun unlinked(c: Context) {
        val p = Prefs(c)
        p.deviceToken = ""
        p.shiftOn = false; p.breakUntil = 0
        synchronized(lock) { queueFile(c).delete() }
        p.log("This phone was unlinked by the factory")
        UsageWatchService.stop(c)
        Watchdog.cancel(c)
    }

    private fun isUnlinked(body: String) = errorCode(body) == "device_unlinked"
    private fun errorCode(body: String) = try { JSONObject(body).optJSONObject("error")?.optString("code") } catch (e: Exception) { null }

    /** One HTTPS call. Returns (status, body) or null when the server can't be reached. */
    private fun call(p: Prefs, method: String, path: String, body: JSONObject?, auth: Boolean = true): Pair<Int, String>? = try {
        val conn = URL(p.serverUrl + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 15_000; conn.readTimeout = 20_000
        conn.setRequestProperty("Accept", "application/json")
        if (auth) conn.setRequestProperty("Authorization", "Bearer ${p.deviceToken}")
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toString().toByteArray()) }
        }
        val code = conn.responseCode
        val text = (if (code < 400) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        code to text
    } catch (e: java.io.IOException) { null }

    fun iso(ms: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(Date(ms))

    fun parseIso(s: String?): Long {
        if (s.isNullOrEmpty() || s == "null") return 0
        for (f in listOf("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", "yyyy-MM-dd'T'HH:mm:ssXXX")) try {
            return SimpleDateFormat(f, Locale.US).parse(s)!!.time
        } catch (e: Exception) {}
        return 0
    }
}
