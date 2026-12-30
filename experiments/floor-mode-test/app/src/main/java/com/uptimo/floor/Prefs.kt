package com.uptimo.floor

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("floor", Context.MODE_PRIVATE)

    var consented: Boolean
        get() = sp.getBoolean("consented", false)
        set(v) = sp.edit().putBoolean("consented", v).apply()
    var shiftOn: Boolean
        get() = sp.getBoolean("shift_on", false)
        set(v) = sp.edit().putBoolean("shift_on", v).apply()
    var shiftStartedAt: Long
        get() = sp.getLong("shift_started_at", 0)
        set(v) = sp.edit().putLong("shift_started_at", v).apply()
    var breakUntil: Long
        get() = sp.getLong("break_until", 0)
        set(v) = sp.edit().putLong("break_until", v).apply()
    var shiftHours: Int
        get() = sp.getInt("shift_hours", 12)
        set(v) = sp.edit().putInt("shift_hours", v).apply()
    var breakMinutes: Int
        get() = sp.getInt("break_minutes", 10)
        set(v) = sp.edit().putInt("break_minutes", v).apply()
    var uptimoUrl: String
        get() = sp.getString("uptimo_url", DEFAULT_URL) ?: DEFAULT_URL
        set(v) = sp.edit().putString("uptimo_url", v).apply()
    var canteenSecret: String
        get() = sp.getString("canteen_secret", DEFAULT_SECRET) ?: DEFAULT_SECRET
        set(v) = sp.edit().putString("canteen_secret", v).apply()
    /** Allowed apps on the floor, besides the phone's own dialer, SMS app, home screen and keyboard. */
    var allowText: String
        get() = sp.getString("allow", FloorRules.defaultAllow.joinToString(", ")) ?: ""
        set(v) = sp.edit().putString("allow", v).apply()
    val allow: Set<String>
        get() = FloorRules.parsePackages(allowText).toSet()

    /** Until when the camera or file picker may open, because Uptimo itself opened it. */
    var pickerPassUntil: Long
        get() = sp.getLong("picker_until", 0)
        set(v) = sp.edit().putLong("picker_until", v).apply()

    /** Last time the phone-area beacon was heard (strong enough and with a valid code). */
    var lastBeaconAt: Long
        get() = sp.getLong("last_beacon", 0)
        set(v) = sp.edit().putLong("last_beacon", v).apply()
    /** Seconds after the beacon is last heard before the block returns. */
    var graceSeconds: Int
        get() = sp.getInt("grace_s", 30)
        set(v) = sp.edit().putInt("grace_s", v).apply()
    /** Weakest beacon signal that still counts as "in the phone area", in dBm. Tune on site. */
    var rssiMin: Int
        get() = sp.getInt("rssi_min", -85)
        set(v) = sp.edit().putInt("rssi_min", v).apply()
    /** This phone is the phone-area beacon (test setup: a spare Android phone on a charger). */
    var isBeacon: Boolean
        get() = sp.getBoolean("is_beacon", false)
        set(v) = sp.edit().putBoolean("is_beacon", v).apply()

    /** Test build "iphone" only: the iBeacon ID (UUID) shown by the iPhone beacon app. Empty = off. */
    var ibeaconUuid: String
        get() = sp.getString("ibeacon_uuid", "") ?: ""
        set(v) = sp.edit().putString("ibeacon_uuid", v.trim()).apply()

    /** Company setting: SMS app allowed on the floor. Off closes the "photo by MMS" leak, but no SMS. */
    var allowSms: Boolean
        get() = sp.getBoolean("allow_sms", true)
        set(v) = sp.edit().putBoolean("allow_sms", v).apply()
    /** Company setting: camera allowed inside the Uptimo window (ticket photos). Off by default. */
    var cameraInUptimo: Boolean
        get() = sp.getBoolean("camera_uptimo", false)
        set(v) = sp.edit().putBoolean("camera_uptimo", v).apply()
    /** Company setting: web addresses (hosts) that may open inside the locked window. */
    var webHostsText: String
        get() = sp.getString("web_hosts", "") ?: ""
        set(v) = sp.edit().putString("web_hosts", v).apply()
    /** Company setting: the phone area opens everything by itself when the beacon is heard. */
    var autoPhoneArea: Boolean
        get() = sp.getBoolean("auto_area", true)
        set(v) = sp.edit().putBoolean("auto_area", v).apply()

    /** Do Not Disturb setting before the shift, put back afterwards. -1 = we didn't change it. */
    var savedFilter: Int
        get() = sp.getInt("saved_filter", -1)
        set(v) = sp.edit().putInt("saved_filter", v).apply()

    /** Set when we have already logged that a permission was found off in this shift. */
    var offNoticeLogged: Boolean
        get() = sp.getBoolean("off_logged", false)
        set(v) = sp.edit().putBoolean("off_logged", v).apply()

    /** Heartbeat written every second while Floor Mode runs in a shift. */
    var lastAlive: Long
        get() = sp.getLong("last_alive", 0)
        set(v) = sp.edit().putLong("last_alive", v).apply()
    /** Android's exit records older than this were already looked at. */
    var exitCheckedAt: Long
        get() = sp.getLong("exit_checked", 0)
        set(v) = sp.edit().putLong("exit_checked", v).apply()

    // ---- Uptimo link (contract v1) ----
    var serverUrl: String
        get() = sp.getString("server_url", "") ?: ""
        set(v) = sp.edit().putString("server_url", v).apply()
    var deviceToken: String
        get() = sp.getString("device_token", "") ?: ""
        set(v) = sp.edit().putString("device_token", v).apply()
    var personName: String
        get() = sp.getString("person_name", "") ?: ""
        set(v) = sp.edit().putString("person_name", v).apply()
    /** New on every install: Uptimo flags a phone that was reinstalled. */
    val installId: String
        get() = sp.getString("install_id", null) ?: java.util.UUID.randomUUID().toString().also { sp.edit().putString("install_id", it).apply() }
    var configVersion: Int
        get() = sp.getInt("config_version", 0)
        set(v) = sp.edit().putInt("config_version", v).apply()
    var previousSecret: String
        get() = sp.getString("prev_secret", "") ?: ""
        set(v) = sp.edit().putString("prev_secret", v).apply()
    var previousSecretUntil: Long
        get() = sp.getLong("prev_secret_until", 0)
        set(v) = sp.edit().putLong("prev_secret_until", v).apply()
    var heartbeatSeconds: Int
        get() = sp.getInt("heartbeat_s", 300)
        set(v) = sp.edit().putInt("heartbeat_s", v).apply()
    var rosterStart: Long
        get() = sp.getLong("roster_start", 0)
        set(v) = sp.edit().putLong("roster_start", v).apply()
    var rosterEnd: Long
        get() = sp.getLong("roster_end", 0)
        set(v) = sp.edit().putLong("roster_end", v).apply()
    var nextRosterStart: Long
        get() = sp.getLong("next_roster_start", 0)
        set(v) = sp.edit().putLong("next_roster_start", v).apply()
    /** End of a roster shift; 0 = use [shiftHours]. */
    var shiftEndsAt: Long
        get() = sp.getLong("shift_ends_at", 0)
        set(v) = sp.edit().putLong("shift_ends_at", v).apply()
    var notAtWorkDay: String
        get() = sp.getString("not_at_work", "") ?: ""
        set(v) = sp.edit().putString("not_at_work", v).apply()
    var bootId: String
        get() = sp.getString("boot_id", "") ?: ""
        set(v) = sp.edit().putString("boot_id", v).apply()
    var bootAt: Long
        get() = sp.getLong("boot_at", 0)
        set(v) = sp.edit().putLong("boot_at", v).apply()
    var lastSentAt: Long
        get() = sp.getLong("last_sent", 0)
        set(v) = sp.edit().putLong("last_sent", v).apply()
    val linked: Boolean get() = deviceToken.isNotEmpty()

    /** Secrets a scanned code may be made with: the current one, and the previous one until its end. */
    fun codeSecrets(now: Long = System.currentTimeMillis()): List<String> =
        listOf(canteenSecret) + (if (previousSecret.isNotEmpty() && now < previousSecretUntil) listOf(previousSecret) else emptyList())

    fun state(): FloorRules.State {
        val hours = if (shiftEndsAt > shiftStartedAt) 0 else shiftHours
        return FloorRules.State(shiftOn, shiftStartedAt, hours, breakUntil, shiftEndsAt)
    }

    fun mode(now: Long = System.currentTimeMillis()) = FloorRules.mode(state(), now, if (autoPhoneArea) lastBeaconAt else 0, graceSeconds * 1000L)

    fun bankResult(pkg: String): String? = sp.getString("bank_$pkg", null)
    fun setBankResult(pkg: String, result: String) = sp.edit().putString("bank_$pkg", result).apply()

    /** Local log of on, off, break and check events only. Never which apps were used. */
    /** When the last shift was ended by the worker (exit code or leaving without it). */
    var shiftEndedAt: Long
        get() = sp.getLong("shift_ended_at", 0)
        set(v) = sp.edit().putLong("shift_ended_at", v).apply()

    /** Times of recent crashes, for spotting a crash loop. */
    var crashTimes: List<Long>
        get() = (sp.getString("crash_times", "") ?: "").split(',').mapNotNull { it.toLongOrNull() }
        set(v) = sp.edit().putString("crash_times", v.takeLast(10).joinToString(",")).apply()

    fun log(event: String) {
        val stamp = SimpleDateFormat("dd MMM HH:mm", Locale.getDefault()).format(Date())
        val lines = (listOf("$stamp  $event") + logLines()).take(200)
        sp.edit().putString("log", lines.joinToString("\n")).apply()
    }

    /** Logs [event] unless the same [key] was logged less than [everyMs] ago (kept across restarts). */
    fun logAtMostEvery(key: String, everyMs: Long, event: String) {
        val now = System.currentTimeMillis()
        if (now - sp.getLong("logged_$key", 0) < everyMs) return
        sp.edit().putLong("logged_$key", now).apply()
        log(event)
    }

    fun logLines(): List<String> = sp.getString("log", "")!!.lines().filter { it.isNotBlank() }

    companion object {
        const val DEFAULT_URL = "https://demo.uptimo.parallaxindia.com"
        /** Test only. A real build gets a per-company secret from the server. */
        const val DEFAULT_SECRET = "uptimo-floor-test-secret-change-me"
    }
}
