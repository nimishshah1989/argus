package com.uptimo.floor

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.ParcelUuid
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Floor Mode during a shift. No accessibility service:
 * - once a second it asks Android which apps are on screen (Usage access) and, if any is not
 *   on the allowed list, draws a cover over the whole screen (Display over other apps);
 * - while the screen is on it listens for the phone-area beacon; hearing it opens everything;
 * - it turns on Do Not Disturb (calls and alarms still ring) so blocked apps can't pop up
 *   messages or be replied to from the notification shade.
 */
class UsageWatchService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var visible: Set<String> = emptySet()
    private var lastQuery = 0L
    private var firstLook = true
    private var usageMissingLogged = false
    private var dndOffLogged = false
    private var scanning = false
    private var lastMode: FloorRules.Mode? = null
    private var lastResumed: String? = null
    private var resumed: Set<String> = emptySet()
    private var resumedEmptySince = 0L
    private var otherSpaceLogged = false
    @Volatile private var cameraBusy = false
    private var cameraCoverLogged = false
    private var lastAlarmSet = 0L
    private var lastHeartbeat = 0L
    private var swept = false
    private var notesMissingLogged = false
    private var callButtonUntil = 0L
    private var lastConfigAt = 0L // settings are pulled on the first heartbeat after each start
    private var dndAccessOffLogged = false

    private val tick = object : Runnable {
        override fun run() {
            // Never let one unexpected error crash Floor Mode in a loop (that leaves the phone
            // unprotected). Log it, keep checking.
            try { check() } catch (e: RuntimeException) {
                Prefs(this@UsageWatchService).logAtMostEvery("checkerr", 600_000, "Floor Mode error, still running: ${e.javaClass.simpleName} ${e.stackTrace.firstOrNull()?.let { "${it.fileName}:${it.lineNumber}" } ?: ""}")
            }
            handler.postDelayed(this, POLL_MS)
        }
    }

    /** Home screens and keyboards on this phone, plus dialers: always allowed. See [PhoneApps]. */
    private val phoneAllowed: Set<String> get() = PhoneApps.get(this).let {
        it.homeAndKeyboards + it.dialers + listOfNotNull(it.callOnlyDialer?.takeIf { callRingingOrOn() }) - it.sms
    }

    /** A real phone call is ringing or on (not a WhatsApp-style internet call). Needs no permission. */
    private fun callRingingOrOn(): Boolean {
        val mode = getSystemService(android.media.AudioManager::class.java)?.mode
        return mode == android.media.AudioManager.MODE_RINGTONE || mode == android.media.AudioManager.MODE_IN_CALL
    }

    /** SMS apps on this phone: open on the floor only while the company allows SMS. */
    private val smsHere: Set<String> get() = PhoneApps.get(this).sms

    /** Dialers and in-call screens: never covered for the camera (video calls). */
    private val dialers: Set<String> get() = PhoneApps.get(this).dialers

    /** Allowed apps now: the company list, with SMS apps added or removed by the SMS switch. */
    private fun allowNow(p: Prefs): Set<String> = FloorRules.allowedNow(p.allow, p.allowSms, smsHere)

    /** Any app opening a camera (Messages' own camera included) shows up here, with no extra permission. */
    private val cameraWatch = object : android.hardware.camera2.CameraManager.AvailabilityCallback() {
        override fun onCameraUnavailable(cameraId: String) { cameraBusy = true; handler.post { check() } }
        override fun onCameraAvailable(cameraId: String) { cameraBusy = false; handler.post { check() } }
    }

    /** Camera apps on this phone, including the one that opens over the lock screen. */
    private val cameraApps: Set<String> by lazy {
        val pm = packageManager
        fun handlers(i: Intent) = pm.queryIntentActivities(i, 0).map { it.activityInfo.packageName }
        (handlers(Intent(MediaStore.ACTION_IMAGE_CAPTURE)) +
            handlers(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)) +
            handlers(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA_SECURE))).toSet() - phoneAllowed
    }
    private var cameraLogged = false

    /** File pickers (and the camera, if the company allows it in Uptimo): only right after Uptimo opens one. */
    private val pickerApps: Set<String> by lazy {
        val pm = packageManager
        fun handlers(i: Intent) = pm.queryIntentActivities(i, 0).map { it.activityInfo.packageName }
        // Only the phone maker's own camera and file apps: a Play Store app that says it can pick
        // files (a chat or cloud app) must not get 3 free minutes.
        (PhoneApps.systemOnly(this, (if (Prefs(this).cameraInUptimo) cameraApps else emptySet()) +
            handlers(Intent(Intent.ACTION_GET_CONTENT).setType("*/*"))) +
            listOf("com.google.android.documentsui", "com.android.documentsui",
                "com.google.android.providers.media.module", "com.android.providers.media.module")).toSet()
    }

    private val shutdownReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val bm = getSystemService(android.os.BatteryManager::class.java)
            val battery = bm?.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 0
            Prefs(c).log("Phone switching off ($battery% battery)")
            Link.record(c, "switching_off", org.json.JSONObject().put("battery", battery.coerceIn(0, 100)))
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.action == Intent.ACTION_SCREEN_ON) startScan() else stopScan()
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) = onBeacon(result)
        override fun onBatchScanResults(results: MutableList<ScanResult>) = results.forEach { onBeacon(it) }
        override fun onScanFailed(errorCode: Int) { Prefs(this@UsageWatchService).log("Bluetooth scan failed ($errorCode)") }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        registerReceiver(screenReceiver, IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_SCREEN_OFF)
        })
        // Best effort: tells Uptimo the phone was switched off (not the app removed). Queued, sent after boot.
        registerReceiver(shutdownReceiver, IntentFilter(Intent.ACTION_SHUTDOWN))
        try { getSystemService(android.hardware.camera2.CameraManager::class.java)?.registerAvailabilityCallback(cameraWatch, handler) }
        catch (e: RuntimeException) {}
        noteHowItStopped()
        watchMedia()
    }

    // ---- Pictures and videos saved while blocking is on ----
    // Android lets no ordinary app block a screenshot of another app. It does tell any app that a new
    // picture or video was added to the phone's media store. We use only that signal: no photo
    // permission, so Uptimo can't open, list or read anyone's pictures, or even see their names.
    // A new picture while blocked is a screenshot or a lock-screen photo (the camera app is covered).
    private var imageObserver: android.database.ContentObserver? = null
    private var videoObserver: android.database.ContentObserver? = null
    private val seenMedia = LinkedHashSet<String>()

    private fun watchMedia() {
        fun observer(video: Boolean) = object : android.database.ContentObserver(handler) {
            override fun onChange(selfChange: Boolean, uris: Collection<android.net.Uri>, flags: Int) {
                if (flags and android.content.ContentResolver.NOTIFY_INSERT != 0) uris.forEach { newMedia(it, video) }
            }
            override fun onChange(selfChange: Boolean, uri: android.net.Uri?) {
                if (Build.VERSION.SDK_INT < 30 && uri != null) newMedia(uri, video)
            }
        }
        try {
            val i = observer(false); val v = observer(true)
            contentResolver.registerContentObserver(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, i)
            contentResolver.registerContentObserver(android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true, v)
            imageObserver = i; videoObserver = v
        } catch (e: RuntimeException) {
            Prefs(this).log("Can't watch for screenshots on this phone")
        }
    }

    private fun newMedia(uri: android.net.Uri, video: Boolean) {
        val id = uri.lastPathSegment?.takeIf { s -> s.all { it.isDigit() } } ?: return
        if (!seenMedia.add((if (video) "v" else "i") + id)) return
        while (seenMedia.size > 200) seenMedia.remove(seenMedia.first())
        val p = Prefs(this)
        if (p.mode() != FloorRules.Mode.BLOCKING) return
        val kind = if (video) "video" else "picture"
        p.log(if (video) "Video saved on the floor (screen recording or camera)" else "Picture saved on the floor (screenshot or photo)")
        Link.record(this, "media_saved", org.json.JSONObject().put("kind", kind).put("mode", "blocking"))
    }

    /** Music or videos playing in the background on the floor: take audio focus so they pause. */
    private fun quietBackgroundAudio(p: Prefs) {
        val am = getSystemService(android.media.AudioManager::class.java) ?: return
        if (!am.isMusicActive || am.mode == android.media.AudioManager.MODE_IN_CALL ||
            am.mode == android.media.AudioManager.MODE_IN_COMMUNICATION) return
        val req = android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN)
            .setOnAudioFocusChangeListener { }.build()
        if (am.requestAudioFocus(req) == android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
            p.logAtMostEvery("audio", 600_000, "Background music or video paused on the floor (shown once per 10 min)")
    }

    /**
     * Android sends no message when Floor Mode is killed (the pull-down "Stop", force stop,
     * a cleaner app). On the way back up, log how long it was off and, on Android 11+, why.
     */
    private fun noteHowItStopped() {
        val p = Prefs(this)
        val now = System.currentTimeMillis()
        if (!p.shiftOn) { p.lastAlive = now; return }
        var why: String? = null
        var reasonCode: String? = null
        if (Build.VERSION.SDK_INT >= 30) try {
            val am = getSystemService(android.app.ActivityManager::class.java)
            val exit = am.getHistoricalProcessExitReasons(packageName, 0, 5).firstOrNull { it.timestamp > p.exitCheckedAt }
            why = when (exit?.reason) {
                android.app.ApplicationExitInfo.REASON_USER_REQUESTED -> "stopped from the pull-down menu or Recents"
                android.app.ApplicationExitInfo.REASON_USER_STOPPED -> "force stopped"
                android.app.ApplicationExitInfo.REASON_CRASH, android.app.ApplicationExitInfo.REASON_CRASH_NATIVE -> "crashed"
                else -> null
            }
            reasonCode = when (exit?.reason) {
                android.app.ApplicationExitInfo.REASON_USER_REQUESTED -> "user_requested"
                android.app.ApplicationExitInfo.REASON_USER_STOPPED -> "force_stopped"
                android.app.ApplicationExitInfo.REASON_CRASH, android.app.ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash"
                else -> null
            }
        } catch (e: RuntimeException) {}
        p.exitCheckedAt = now
        val gap = FloorRules.offGapMs(p.lastAlive, now)
        if (gap != null || why != null) {
            val secs = gap?.let { " for ${it / 1000} s" } ?: ""
            p.log("Floor Mode was off$secs during the shift${why?.let { " ($it)" } ?: ""}; back on")
            Link.record(this, "app_was_off", org.json.JSONObject().put("seconds", (gap ?: 0) / 1000)
                .put("reason", reasonCode ?: org.json.JSONObject.NULL))
        }
        if (reasonCode == "crash") noteCrash(p, now)
        p.lastAlive = now
    }

    /** Three crashes within 5 minutes: tell HR at once as a failed phone check, not only in the log. */
    private fun noteCrash(p: Prefs, now: Long) {
        val recent = (p.crashTimes + now).filter { now - it < 5 * 60_000L }
        p.crashTimes = recent
        if (recent.size >= 3) {
            p.logAtMostEvery("crashloop", 600_000, "Floor Mode keeps crashing (${recent.size} times in 5 min)")
            Link.record(this, "phone_check", org.json.JSONObject().put("passed", false)
                .put("failed", org.json.JSONArray(listOf("crash_loop"))).put("android", Build.VERSION.RELEASE)
                .put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("appVersion", BuildConfig.VERSION_NAME))
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf(); return START_NOT_STICKY
        }
        startInForeground()
        handler.removeCallbacks(tick)
        // Look back far enough to see the app already on screen when Floor Mode comes back after
        // a kill; 10 s missed it and left that app uncovered (emulator, 28 Dec). Only on first start.
        if (lastQuery == 0L) lastQuery = System.currentTimeMillis() - LOOKBACK_MS
        if (getSystemService(PowerManager::class.java)?.isInteractive == true) startScan()
        handler.post(tick)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(tick)
        try { getSystemService(android.hardware.camera2.CameraManager::class.java)?.unregisterAvailabilityCallback(cameraWatch) }
        catch (e: RuntimeException) {}
        hideCover()
        stopScan()
        restoreDnd()
        try { unregisterReceiver(screenReceiver) } catch (e: RuntimeException) {}
        try { unregisterReceiver(shutdownReceiver) } catch (e: RuntimeException) {}
        listOfNotNull(imageObserver, videoObserver).forEach { try { contentResolver.unregisterContentObserver(it) } catch (e: RuntimeException) {} }
        super.onDestroy()
    }

    private fun check() {
        val p = Prefs(this)
        val now = System.currentTimeMillis()
        val mode = p.mode(now)
        if (mode == FloorRules.Mode.OFF || mode == FloorRules.Mode.SHIFT_ENDED) {
            Watchdog.cancel(this); hideCover(); stopSelf(); return
        }
        p.lastAlive = now
        if (now - lastAlarmSet > 20_000) { Watchdog.arm(this); lastAlarmSet = now }
        // Heartbeat, then send: the newest event in each upload is "now", so Uptimo can spot a wrong clock.
        if (p.linked && now - lastHeartbeat >= p.heartbeatSeconds * 1000L) {
            lastHeartbeat = now
            // The link to Uptimo must never stop blocking: any error here is logged and skipped.
            try {
                if (now - lastConfigAt > 6 * 3_600_000L) { lastConfigAt = now; Link.fetchConfigSoon(this) }
                Link.heartbeat(this, when (mode) { FloorRules.Mode.ON_BREAK -> "break"; FloorRules.Mode.PHONE_AREA -> "phone_area"; else -> "blocking" })
            } catch (e: RuntimeException) {
                p.logAtMostEvery("linkerr", 3_600_000, "Couldn't report to Uptimo: ${e.javaClass.simpleName}")
            }
        }
        if (mode != lastMode) {
            // A break that ran out by itself (an ended-by-code break is recorded where it ends).
            if (lastMode == FloorRules.Mode.ON_BREAK && mode != FloorRules.Mode.ON_BREAK && p.breakUntil in 1..now) {
                p.log("Break time over"); Link.record(this, "break_ended", org.json.JSONObject().put("how", "timeout")); p.breakUntil = 0
            }
            if (lastMode != null && (mode == FloorRules.Mode.PHONE_AREA || lastMode == FloorRules.Mode.PHONE_AREA))
                p.log(if (mode == FloorRules.Mode.PHONE_AREA) "Entered phone area" else "Left phone area")
                Link.record(this, if (mode == FloorRules.Mode.PHONE_AREA) "phone_area_entered" else "phone_area_left")
            lastMode = mode
        }
        visible = currentVisible(now)
        // Leak catch: the camera can open over the lock screen, where no app can draw a cover.
        val onScreen = FloorRules.onScreen(visible, lastResumed)
        val cam = mode == FloorRules.Mode.BLOCKING && onScreen.any { it in cameraApps } &&
            !(now < p.pickerPassUntil && p.cameraInUptimo)
        if (cam && !cameraLogged) {
            val locked = getSystemService(android.app.KeyguardManager::class.java)?.isKeyguardLocked == true
            p.log(if (locked) "Camera opened on the lock screen during the shift" else "Camera opened during the shift")
            if (locked) Link.record(this, "camera_lock_screen")
            cameraLogged = true
        } else if (!cam) cameraLogged = false
        if (mode != FloorRules.Mode.BLOCKING) {
            swept = false; hideCover(); restoreDnd(); return
        }
        applyDnd(p)
        quietBackgroundAudio(p)
        val notesOk = FloorNotifications.granted(this)
        if (!notesOk && !notesMissingLogged) {
            p.log("Notification access is OFF, so chat messages can still be read and answered from the pull-down")
            Link.record(this, "protection_off", org.json.JSONObject().put("what", "notifications")); notesMissingLogged = true
        } else if (notesOk && notesMissingLogged) {
            Link.record(this, "protection_on", org.json.JSONObject().put("what", "notifications")); notesMissingLogged = false
        }
        if (lastMode == FloorRules.Mode.BLOCKING && !swept) { FloorNotifications.instance?.sweep(); swept = true }
        if (Build.VERSION.SDK_INT < SelfTest.MIN_SDK) {
            p.logAtMostEvery("oldandroid", 3_600_000, "Android ${Build.VERSION.RELEASE} is not supported yet, so nothing is blocked")
            hideCover(); return
        }
        if (!hasUsageAccess(this)) {
            if (!usageMissingLogged) { p.log("Usage access is OFF, so nothing is blocked"); usageMissingLogged = true
                startInForeground()
                Link.record(this, "protection_off", org.json.JSONObject().put("what", "usage_access")) }
            hideCover(); return
        }
        if (usageMissingLogged) { Link.record(this, "protection_on", org.json.JSONObject().put("what", "usage_access")); startInForeground() }
        usageMissingLogged = false
        val allow = allowNow(p)
        val locked = getSystemService(android.app.KeyguardManager::class.java)?.isKeyguardLocked == true
        val camCover = FloorRules.coverForCamera(cameraBusy, locked, onScreen, packageName,
            (allow - dialers) - phoneAllowed, now < p.pickerPassUntil && p.cameraInUptimo)
        if (camCover && !cameraCoverLogged) {
            p.logAtMostEvery("cam", 600_000, "Camera used inside an allowed app (for example SMS); covered (shown once per 10 min)")
            Link.record(this, "camera_in_allowed_app")
            cameraCoverLogged = true
        }
        else if (!camCover) cameraCoverLogged = false
        // Calls always win, but only for the calling app itself: while a real call rings or is on,
        // or for 3 minutes after the cover's Call button, the screen is left uncovered as long as a
        // calling app is the one in front (even if a wrong "still open" screen would cover it).
        // Instagram, Chrome or the camera opened over a call are in front, so they are covered.
        val callOnlyNow = PhoneApps.get(this).callOnlyDialer
        val callFront = lastResumed?.substringBefore('/')?.let {
            it in dialers || it == "com.android.phone" || (it == callOnlyNow && callRingingOrOn()) } == true
        val callPass = callFront && (callRingingOrOn() || now < callButtonUntil)
        val spaces = getSystemService(android.os.UserManager::class.java)?.userProfiles?.size ?: 1
        val otherSpace = !callRingingOrOn() && FloorRules.coverForOtherSpace(spaces, resumedEmptySince, now, locked)
        if (otherSpace && !otherSpaceLogged) { p.log("An app from a second app space was opened on the floor"); otherSpaceLogged = true }
        else if (!otherSpace) otherSpaceLogged = false
        val block = otherSpace || !callPass && (camCover || FloorRules.shouldCover(onScreen, packageName, allow, phoneAllowed, pickerApps, p.pickerPassUntil, now))
        if (block) showCover() else hideCover()
    }

    /** Apps on screen now, from the usage events since the last look. */
    private fun currentVisible(now: Long): Set<String> {
        val usm = getSystemService(UsageStatsManager::class.java) ?: return visible
        // Usage access set to "deny" (not just switched off) makes this throw (emulator, 29 Dec).
        val events = try { usm.queryEvents(lastQuery, now) } catch (e: SecurityException) { return visible } ?: return visible
        lastQuery = now
        val list = ArrayList<Pair<String, FloorRules.Ev>>()
        val e = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            when (e.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> list.add(FloorRules.screenKey(e.packageName, e.className) to FloorRules.Ev.RESUMED)
                UsageEvents.Event.ACTIVITY_STOPPED -> list.add(FloorRules.screenKey(e.packageName, e.className) to FloorRules.Ev.STOPPED)
                UsageEvents.Event.ACTIVITY_PAUSED -> list.add(FloorRules.screenKey(e.packageName, e.className) to FloorRules.Ev.PAUSED)
                // Android 9 and older have no "stopped" event; "moved to background" is the closest.
                UsageEvents.Event.MOVE_TO_BACKGROUND -> if (Build.VERSION.SDK_INT < 29)
                    list.add(FloorRules.screenKey(e.packageName, e.className) to FloorRules.Ev.STOPPED)
            }
        }
        lastResumed = FloorRules.lastResumed(lastResumed, list)
        resumed = FloorRules.resumedAfter(resumed, list)
        if (resumed.isEmpty()) { if (resumedEmptySince == 0L) resumedEmptySince = now } else resumedEmptySince = 0
        // First look after a (re)start covers hours of history: trust only the screen resumed
        // last, so a screen whose "stopped" event went missing can't cover the phone for good.
        if (firstLook) { firstLook = false; return emptySet() }
        return FloorRules.visibleAfter(visible, list)
    }

    // ---- Phone-area beacon ----

    @SuppressLint("MissingPermission")
    private fun startScan() {
        if (scanning) return
        val scanner = getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner ?: return
        val filters = mutableListOf(ScanFilter.Builder().setServiceData(ParcelUuid(BeaconCode.SERVICE), null).build())
        val ib = if (BuildConfig.ACCEPT_IBEACON) BeaconCode.parseUuid(Prefs(this).ibeaconUuid) else null
        if (ib != null) {
            val prefix = BeaconCode.ibeaconPrefix(ib)
            filters += ScanFilter.Builder()
                .setManufacturerData(BeaconCode.APPLE_ID, prefix, ByteArray(prefix.size) { 0xFF.toByte() }).build()
        }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        try { scanner.startScan(filters, settings, scanCallback); scanning = true }
        catch (e: SecurityException) { Prefs(this).log("No Bluetooth permission, so the phone area can't be detected") }
        catch (e: IllegalStateException) { /* Bluetooth is off: stays blocked */ }
    }

    @SuppressLint("MissingPermission")
    private fun stopScan() {
        if (!scanning) return
        scanning = false
        try { getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner?.stopScan(scanCallback) }
        catch (e: RuntimeException) {}
    }

    private fun onBeacon(r: ScanResult) {
        val p = Prefs(this)
        val now = System.currentTimeMillis()
        if (r.rssi < p.rssiMin) return
        val data = r.scanRecord?.getServiceData(ParcelUuid(BeaconCode.SERVICE))
        val signed = BeaconCode.valid(p.canteenSecret, data, now)
        val iphone = BuildConfig.ACCEPT_IBEACON &&
            BeaconCode.isIBeacon(r.scanRecord?.getManufacturerSpecificData(BeaconCode.APPLE_ID), BeaconCode.parseUuid(p.ibeaconUuid))
        if (!signed && !iphone) return
        p.lastBeaconAt = now
        handler.post { check() }
    }

    // ---- Do Not Disturb: calls and alarms ring, blocked apps' messages stay hidden ----

    private fun applyDnd(p: Prefs) {
        val nm = getSystemService(NotificationManager::class.java)
        if (!nm.isNotificationPolicyAccessGranted) {
            if (!dndAccessOffLogged) { p.log("Do Not Disturb access is OFF"); dndAccessOffLogged = true
                Link.record(this, "protection_off", org.json.JSONObject().put("what", "dnd_access")) }
            return
        }
        if (dndAccessOffLogged) { dndAccessOffLogged = false; Link.record(this, "protection_on", org.json.JSONObject().put("what", "dnd_access")) }
        val f = nm.currentInterruptionFilter
        if (p.savedFilter == -1) {
            p.savedFilter = f
            val cats = NotificationManager.Policy.PRIORITY_CATEGORY_CALLS or
                NotificationManager.Policy.PRIORITY_CATEGORY_REPEAT_CALLERS or
                NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS
            val any = NotificationManager.Policy.PRIORITY_SENDERS_ANY
            val effects = NotificationManager.Policy.SUPPRESSED_EFFECT_PEEK or
                NotificationManager.Policy.SUPPRESSED_EFFECT_STATUS_BAR or
                NotificationManager.Policy.SUPPRESSED_EFFECT_BADGE or
                NotificationManager.Policy.SUPPRESSED_EFFECT_NOTIFICATION_LIST or
                NotificationManager.Policy.SUPPRESSED_EFFECT_FULL_SCREEN_INTENT or
                NotificationManager.Policy.SUPPRESSED_EFFECT_AMBIENT or
                NotificationManager.Policy.SUPPRESSED_EFFECT_LIGHTS
            // Android 11+: "priority conversations" (a WhatsApp chat marked important) must not break through.
            val policy = if (Build.VERSION.SDK_INT >= 30) NotificationManager.Policy(cats, any, any, effects,
                NotificationManager.Policy.CONVERSATION_SENDERS_NONE)
            else if (Build.VERSION.SDK_INT >= 28) NotificationManager.Policy(cats, any, any,
                NotificationManager.Policy.SUPPRESSED_EFFECT_PEEK or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_STATUS_BAR or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_BADGE or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_NOTIFICATION_LIST or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_FULL_SCREEN_INTENT or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_AMBIENT or
                    NotificationManager.Policy.SUPPRESSED_EFFECT_LIGHTS)
            else NotificationManager.Policy(cats, any, any)
            try { nm.notificationPolicy = policy } catch (e: RuntimeException) {}
            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
            p.log("Do Not Disturb on for the floor (calls still ring)")
            dndOffLogged = false
        } else if (f == NotificationManager.INTERRUPTION_FILTER_ALL) {
            if (!dndOffLogged) { p.log("Do Not Disturb was switched off on the floor; turned back on"); dndOffLogged = true
                Link.record(this, "dnd_switched_off") }
            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        }
    }

    private fun restoreDnd() {
        val p = Prefs(this)
        val saved = p.savedFilter
        if (saved == -1) return
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.isNotificationPolicyAccessGranted) nm.setInterruptionFilter(saved)
        p.savedFilter = -1
    }

    // ---- Cover ----

    /** Covers on screen, one per display: LG's Dual Screen case and similar add a second display. */
    private val covers = HashMap<Int, Pair<WindowManager, View>>()
    private var overlayMissingLogged = false

    private fun showCover() {
        if (!Settings.canDrawOverlays(this)) {
            if (!overlayMissingLogged) { Prefs(this).log("Display over other apps is OFF, so nothing can be covered"); overlayMissingLogged = true
                Link.record(this, "protection_off", org.json.JSONObject().put("what", "overlay")) }
            return
        }
        if (overlayMissingLogged) { Prefs(this).log("Display over other apps is back ON")
            Link.record(this, "protection_on", org.json.JSONObject().put("what", "overlay")) }
        overlayMissingLogged = false
        val dm = getSystemService(android.hardware.display.DisplayManager::class.java)
        val displays = dm?.displays?.filter { it.state != android.view.Display.STATE_OFF } ?: emptyList()
        val main = android.view.Display.DEFAULT_DISPLAY
        var added = false
        for (d in displays.ifEmpty { listOfNotNull(dm?.getDisplay(main)) }) {
            if (covers.containsKey(d.displayId)) continue
            val ctx = if (d.displayId == main) this else createDisplayContext(d)
            val wm = ctx.getSystemService(WindowManager::class.java) ?: continue
            val box = coverView(ctx, withButtons = d.displayId == main)
            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.OPAQUE
            )
            try { wm.addView(box, lp); covers[d.displayId] = wm to box; added = true }
            catch (e: RuntimeException) {
                Prefs(this).logAtMostEvery("coverfail${d.displayId}", 600_000,
                    "Could not cover screen ${d.displayId} (${d.name}): ${e.javaClass.simpleName}")
            }
        }
        // One line per 10 minutes at most: 0.3 filled the log with these (emulator, 28 Dec).
        if (added) Prefs(this).logAtMostEvery("cover", 600_000,
            "Blocked app covered on ${covers.size} screen(s) (shown once per 10 min)")
    }

    private fun coverView(ctx: Context, withButtons: Boolean): View {
        val pad = (24 * ctx.resources.displayMetrics.density).toInt()
        val box = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.rgb(20, 24, 31))
            setPadding(pad, pad, pad, pad)
        }
        box.addView(TextView(ctx).apply {
            text = if (Prefs(this@UsageWatchService).allowSms) "On the floor, only calls, SMS and Uptimo open."
                else "On the floor, only calls and Uptimo open."
            textSize = 22f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        })
        box.addView(TextView(ctx).apply {
            text = "Everything opens again in the phone area or on a break."
            textSize = 16f; setTextColor(Color.LTGRAY); gravity = Gravity.CENTER
            setPadding(0, pad / 2, 0, pad)
        })
        if (!withButtons) return box
        box.addView(Button(ctx).apply {
            text = "Go to home screen"; isAllCaps = false
            setOnClickListener {
                // Keep the cover up: the next check removes it once home is really in front.
                // Hiding first showed the blocked app for about a second (Bhaven's LG, 29 Dec).
                startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        })
        box.addView(Button(ctx).apply {
            // Calls, emergency numbers included, must always work, even if the cover is wrong.
            text = "Make a call (emergency too)"; isAllCaps = false
            setOnClickListener {
                callButtonUntil = System.currentTimeMillis() + 3 * 60_000L
                hideCover()
                Prefs(this@UsageWatchService).log("Call button on the cover used")
                startActivity(Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        })
        box.addView(Button(ctx).apply {
            // Always a way out, even if the cover is wrong and won't come down: ends the shift,
            // and HR sees "Exited without a code". Two taps so a pocket press can't do it.
            text = "Phone stuck? Leave without a code (HR will see this)"; isAllCaps = false
            var armedAt = 0L
            setOnClickListener {
                val now = System.currentTimeMillis()
                if (now - armedAt > 5_000) { armedAt = now; text = "Tap again to leave the shift (HR will see this)"
                    postDelayed({ if (System.currentTimeMillis() - armedAt >= 5_000) text = "Phone stuck? Leave without a code (HR will see this)" }, 5_100) }
                else { hideCover(); Shifts.leaveWithoutCode(this@UsageWatchService, "from the cover") }
            }
        })
        box.addView(Button(ctx).apply {
            text = "Phone area not working? Scan the canteen code"; isAllCaps = false
            setOnClickListener {
                hideCover()
                startActivity(Intent(this@UsageWatchService, MainActivity::class.java)
                    .putExtra(MainActivity.EXTRA_SCAN, true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
            }
        })
        return box
    }

    private fun hideCover() {
        for ((wm, v) in covers.values) try { wm.removeView(v) } catch (e: RuntimeException) {}
        covers.clear()
    }

    private fun startInForeground() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Floor Mode", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle(if (hasUsageAccess(this)) "Floor Mode is on for your shift" else "Floor Mode is NOT blocking: usage access is off")
            .setContentText(if (hasUsageAccess(this)) "Calls, SMS and Uptimo only. Everything opens in the phone area."
                else "Open Uptimo Floor and redo setup step 1. Your supervisor can see this.")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(1, n)
        }
    }

    companion object {
        private const val POLL_MS = 1000L
        private const val LOOKBACK_MS = 6 * 3_600_000L
        private const val CHANNEL = "floor"
        const val ACTION_STOP = "stop"

        fun start(c: Context) = c.startForegroundService(Intent(c, UsageWatchService::class.java))
        fun stop(c: Context) = c.stopService(Intent(c, UsageWatchService::class.java))

        fun hasUsageAccess(c: Context): Boolean {
            val ops = c.getSystemService(android.app.AppOpsManager::class.java)
            val op = android.app.AppOpsManager.OPSTR_GET_USAGE_STATS
            val uid = android.os.Process.myUid()
            val mode = if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow(op, uid, c.packageName)
                else @Suppress("DEPRECATION") ops.checkOpNoThrow(op, uid, c.packageName)
            return mode == android.app.AppOpsManager.MODE_ALLOWED
        }
    }
}
