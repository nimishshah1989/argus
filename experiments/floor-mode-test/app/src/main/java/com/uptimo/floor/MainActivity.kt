package com.uptimo.floor

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var prefs: Prefs
    private lateinit var status: TextView
    private lateinit var serviceLine: TextView
    private lateinit var logView: TextView

    private val scan = registerForActivityResult(ScanContract()) { result ->
        val text = result.contents ?: return@registerForActivityResult
        onCanteenCode(text)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        if (!prefs.consented) showConsent() else build()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_SCAN, false) && prefs.consented) startScan()
    }

    override fun onPause() {
        super.onPause()
        ticker.removeCallbacks(tick)
    }

    private var lastConfigFetch = 0L

    override fun onResume() {
        super.onResume()
        ticker.removeCallbacks(tick); ticker.postDelayed(tick, 10_000)
        if (!prefs.consented) return
        // Opening the app pulls the company's settings, at most once a minute: a config change the server
        // didn't mark with a new version (a server update) still reaches the phone (emulator, 30 Dec).
        if (prefs.linked && System.currentTimeMillis() - lastConfigFetch > 60_000) {
            lastConfigFetch = System.currentTimeMillis(); Link.fetchConfigSoon(this)
        }
        refresh()
        if (intent.getBooleanExtra(EXTRA_SCAN, false)) {
            intent.removeExtra(EXTRA_SCAN)
            startScan()
        }
        TestCodeReceiver.pending?.let { TestCodeReceiver.pending = null; prefs.log("Code given by the test hook"); onCanteenCode(it) }
    }

    /** The in-app notice a person must accept before Floor Mode can be turned on. */
    private fun showConsent() {
        val ui = Ui(this)
        ui.heading("Before you start")
        ui.body(
            "This is a test version of Uptimo Floor Mode. Joining is your choice.\n\n" +
            "What it does: during your shift, on the factory floor, only phone calls, SMS and Uptimo open. " +
            "Every other app is covered, WhatsApp, browsers and payment apps included, and messages from " +
            "them stay silent (Do Not Disturb; calls still ring). In the phone area everything opens by itself.\n\n" +
            "What it can see: which app is on screen, so it knows when to cover it, and whether the phone-area " +
            "Bluetooth signal is nearby. It does not read your messages, does not keep a list of apps you used, " +
            "does not use your location, and sends nothing anywhere. It keeps a short log on this phone of when " +
            "shifts started and stopped, when the phone area was entered and left, and when Floor Mode was switched off.\n\n" +
            "How to stop: scan the exit code at the gate. If you have to leave without it, tap \"Leave without a code\". " +
            "In the full version HR sees both, and also sees if the phone goes quiet because the app was stopped or uninstalled."
        )
        ui.button("I agree, continue") {
            prefs.consented = true
            prefs.log("Notice accepted")
            build()
            refresh()
        }
        ui.button("No thanks") { finish() }
        setContentView(ui.root)
    }

    private lateinit var setupButtons: List<Pair<android.widget.Button, String>>
    private lateinit var startButton: android.widget.Button
    private lateinit var leaveButton: android.widget.Button
    private lateinit var endBreakButton: android.widget.Button
    private lateinit var notAtWorkButton: android.widget.Button
    private lateinit var linkLine: TextView
    private val ticker = android.os.Handler(android.os.Looper.getMainLooper())
    private val tick = object : Runnable { override fun run() { refresh(); ticker.postDelayed(this, 10_000) } }

    private fun build() {
        val ui = Ui(this)
        ui.heading("Uptimo Floor (test ${BuildConfig.VERSION_NAME})")
        status = ui.body("").apply {
            textSize = 20f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(ui.pad, ui.pad, ui.pad, ui.pad)
        }
        serviceLine = ui.body("")
        linkLine = ui.body("")

        ui.heading("Shift")
        startButton = ui.button("Start shift (tap here, or scan the entry code)") { startShift("tap") }
        endBreakButton = ui.button("End break now: back to the floor") { endBreak("by tap") }
        notAtWorkButton = ui.button("Not at work today (day off, leave)") { notAtWorkToday() }
        ui.button("Scan a code: entry, break, exit or Link phone") { startScan() }
        ui.button("Camera not working? Type the link code") { typeLinkCode() }
        leaveButton = ui.button("Leave without a code (HR will see this)") { confirmLeave() }

        ui.heading("Work")
        ui.button("Open Uptimo") { startActivity(Intent(this, WebAppActivity::class.java)) }

        ui.heading("Setup, once")
        val b1 = ui.button("") {
            // Opens this app's own page where the phone supports it, else the full list.
            try { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:$packageName"))) }
            catch (e: android.content.ActivityNotFoundException) { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
            Toast.makeText(this, "Find \"Uptimo Floor\" in the list and switch it on.", Toast.LENGTH_LONG).show()
        }
        val b2 = ui.button("") {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        val b3 = ui.button("") {
            val perms = mutableListOf<String>()
            if (Build.VERSION.SDK_INT >= 33) perms += Manifest.permission.POST_NOTIFICATIONS
            if (Build.VERSION.SDK_INT >= 31) { perms += Manifest.permission.BLUETOOTH_SCAN; perms += Manifest.permission.BLUETOOTH_ADVERTISE }
            if (Build.VERSION.SDK_INT < 31 || BuildConfig.ACCEPT_IBEACON) perms += Manifest.permission.ACCESS_FINE_LOCATION
            requestPermissions(perms.toTypedArray(), 1)
            if (Build.VERSION.SDK_INT >= 29 && (Build.VERSION.SDK_INT <= 30 || BuildConfig.ACCEPT_IBEACON)) Toast.makeText(this,
                "Next, set Location for this app to \"Allow all the time\". It is used only to hear the phone-area signal.",
                Toast.LENGTH_LONG).show()
        }
        val b4 = ui.button("") { startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) }
        val b5 = ui.button("") {
            @android.annotation.SuppressLint("BatteryLife")
            val i = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))
            try { startActivity(i) } catch (e: android.content.ActivityNotFoundException) {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            }
        }
        val b6 = ui.button("") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            Toast.makeText(this, "Find \"Uptimo Floor\" and allow it. It holds back notifications from blocked apps; it never reads them.", Toast.LENGTH_LONG).show()
        }
        ui.button("Check this phone (runs by itself at shift start)") { selfTest(announce = true) }
        setupButtons = listOf(b1 to "1. Usage access", b2 to "2. Display over other apps",
            b3 to "3. Notifications and Nearby devices", b4 to "4. Do Not Disturb access",
            b5 to "5. Battery: don't optimise", b6 to "6. Notification access")
        ui.body(
            "Switch greyed out? Open App info, tap ⋮ at the top right, \"Allow restricted settings\". " +
            "Xiaomi, Redmi, POCO: in App info also turn on Autostart and \"Display pop-up windows while running in the background\"."
        )
        ui.button("Open App info") {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }

        ui.heading("Test tools")
        ui.button("Bank and UPI app check (on a break)") { startActivity(Intent(this, BankCheckActivity::class.java)) }
        ui.button("Make THIS phone the phone-area beacon (not during a shift)") {
            // Otherwise one worker's phone could open the phone area for everyone nearby.
            if (prefs.shiftOn && prefs.mode() != FloorRules.Mode.SHIFT_ENDED) {
                prefs.log("Tried to turn on beacon mode during a shift")
                Link.record(this, "settings_attempt")
                Toast.makeText(this, "Not during a shift.", Toast.LENGTH_LONG).show()
            } else startActivity(Intent(this, BeaconActivity::class.java))
        }
        ui.button("Settings (locked during a shift)") {
            if (prefs.linked) {
                Toast.makeText(this, "Settings are set by the factory in Uptimo.", Toast.LENGTH_LONG).show()
            } else if (FloorRules.settingsLocked(prefs.mode())) {
                prefs.log("Tried to open settings during a shift")
                Link.record(this, "settings_attempt")
                Toast.makeText(this, "Settings are locked until you scan the exit code.", Toast.LENGTH_LONG).show()
            } else startActivity(Intent(this, SettingsActivity::class.java))
        }

        ui.heading("Log on this phone")
        logView = ui.body("")
        setContentView(ui.root)
    }

    private fun refresh() {
        if (!::status.isInitialized) return
        val nm = getSystemService(android.app.NotificationManager::class.java)
        val supported = Build.VERSION.SDK_INT >= SelfTest.MIN_SDK
        val on = supported && UsageWatchService.hasUsageAccess(this) && Settings.canDrawOverlays(this)
        val full = on && FloorNotifications.granted(this)
        val done = listOf(UsageWatchService.hasUsageAccess(this), Settings.canDrawOverlays(this),
            bluetoothAllowed(), nm.isNotificationPolicyAccessGranted,
            getSystemService(android.os.PowerManager::class.java).isIgnoringBatteryOptimizations(packageName),
            FloorNotifications.granted(this))
        setupButtons.forEachIndexed { i, (btn, label) -> btn.text = if (done[i]) "✓ $label: allowed" else "$label: tap to allow" }
        val missing12 = listOfNotNull(if (!done[0]) "1" else null, if (!done[1]) "2" else null)
        serviceLine.text = if (missing12.isNotEmpty()) "Setup not finished: step ${missing12.joinToString(" and ")} must be allowed before anything is blocked."
            else if (done.drop(2).any { !it }) "Steps 3 to 6 are not all done. Tap Check this phone to see what is missing."
            else "Setup complete."
        if (!on && prefs.shiftOn && !prefs.offNoticeLogged) {
            prefs.log("Floor Mode found OFF during a shift")
            prefs.offNoticeLogged = true
        }
        if (prefs.shiftOn && prefs.mode() != FloorRules.Mode.SHIFT_ENDED) UsageWatchService.start(this)
        val time = SimpleDateFormat("HH:mm", Locale.getDefault())
        status.text = when (prefs.mode()) {
            FloorRules.Mode.OFF -> "No shift running. Nothing is blocked."
            FloorRules.Mode.SHIFT_ENDED -> "Shift time is over. Nothing is blocked. Scan the exit code to check out."
            FloorRules.Mode.ON_BREAK -> {
                val left = ((prefs.breakUntil - System.currentTimeMillis() + 59_999) / 60_000).coerceAtLeast(1)
                "ON A BREAK: $left min left (until ${time.format(Date(prefs.breakUntil))}). All apps open until then. " +
                    "Back on the floor? Scan the entry code or tap End break now."
            }
            FloorRules.Mode.PHONE_AREA -> "In the phone area. Nothing is blocked."
            FloorRules.Mode.BLOCKING ->
                if (!supported) "Shift running, but Android ${Build.VERSION.RELEASE} isn't supported, so nothing is blocked."
                else if (!on) "Shift running, but Floor Mode is off, so nothing is blocked."
                else if (!full) "On the floor, but chat messages can still be answered from the pull-down. Allow setup step 6."
                else if (prefs.allowSms) "On the floor. Only calls, SMS and Uptimo open." else "On the floor. Only calls and Uptimo open."
        }
        status.setBackgroundColor(when (prefs.mode()) {
            FloorRules.Mode.BLOCKING -> if (full) android.graphics.Color.rgb(255, 224, 224) else android.graphics.Color.rgb(255, 240, 200)
            FloorRules.Mode.ON_BREAK, FloorRules.Mode.PHONE_AREA -> android.graphics.Color.rgb(214, 245, 222)
            else -> android.graphics.Color.rgb(232, 236, 241)
        })
        val running = prefs.shiftOn && prefs.mode() != FloorRules.Mode.SHIFT_ENDED
        startButton.visibility = if (running) android.view.View.GONE else android.view.View.VISIBLE
        val today = Shifts.dayKey(System.currentTimeMillis())
        notAtWorkButton.visibility = if (prefs.linked && !running && prefs.notAtWorkDay != today &&
            prefs.rosterStart > 0 && Shifts.dayKey(prefs.rosterStart) == today) android.view.View.VISIBLE else android.view.View.GONE
        val t = SimpleDateFormat("HH:mm", Locale.getDefault())
        linkLine.text = if (!prefs.linked) "Not linked to Uptimo yet: HR shows a \"Link phone\" code; scan it with the button below."
            else "Linked to Uptimo as ${prefs.personName}." +
                (if (running) " Shift running." else if (prefs.rosterStart > System.currentTimeMillis()) " Next shift starts ${t.format(Date(prefs.rosterStart))}." else "") +
                Link.pending(this).let { if (it > 0) " $it record(s) waiting to send." else "" }
        endBreakButton.visibility = if (prefs.mode() == FloorRules.Mode.ON_BREAK) android.view.View.VISIBLE else android.view.View.GONE
        leaveButton.visibility = if (prefs.shiftOn) android.view.View.VISIBLE else android.view.View.GONE
        logView.text = prefs.logLines().take(30).joinToString("\n").ifEmpty { "Nothing yet." }
    }

    private fun startShift(how: String) {
        if (prefs.shiftOn && prefs.mode() != FloorRules.Mode.SHIFT_ENDED) {
            Toast.makeText(this, "Your shift is already running.", Toast.LENGTH_SHORT).show(); return
        }
        Shifts.start(this, how)
        val screens = getSystemService(android.hardware.display.DisplayManager::class.java)?.displays?.size ?: 1
        prefs.log("Phone: ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}, screens: $screens")
        if (prefs.linked) Link.fetchConfigSoon(this)
        refresh()
        selfTest(announce = false)
    }

    /** Proves this phone can block, logs the result and shows anything that failed. */
    private fun selfTest(announce: Boolean) {
        SelfTest(this).run { checks ->
            val bad = checks.filter { !it.ok }
            prefs.log(if (bad.isEmpty()) "Phone check passed" else "Phone check FAILED: " + bad.joinToString("; ") { it.name })
            val screens = getSystemService(android.hardware.display.DisplayManager::class.java)?.displays?.size ?: 1
            Link.record(this, "phone_check", org.json.JSONObject().put("passed", bad.isEmpty())
                .put("failed", org.json.JSONArray(bad.map { it.key })).put("android", Build.VERSION.RELEASE)
                .put("model", "${Build.MANUFACTURER} ${Build.MODEL}").put("screens", screens).put("appVersion", BuildConfig.VERSION_NAME))
            if (bad.isEmpty() && !announce) return@run
            AlertDialog.Builder(this)
                .setTitle(if (bad.isEmpty()) "This phone passed" else "This phone is not protected yet")
                .setMessage(checks.joinToString("\n") { (if (it.ok) "✓ " else "✗ ") + it.name + (if (it.ok) "" else "\n    " + it.fix) })
                .setPositiveButton("OK", null).show()
            refresh()
        }
    }

    private fun endBreak(how: String) {
        if (prefs.mode() != FloorRules.Mode.ON_BREAK) return
        prefs.breakUntil = 0
        prefs.log("Break ended $how")
        Link.record(this, "break_ended", org.json.JSONObject().put("how", if (how == "by tap") "tap" else "entry_code"))
        UsageWatchService.start(this)
        Toast.makeText(this, "Break over. Back on the floor: only calls, SMS and Uptimo open.", Toast.LENGTH_LONG).show()
        refresh()
    }

    private fun confirmLeave() {
        if (!prefs.shiftOn) { Toast.makeText(this, "No shift is running.", Toast.LENGTH_SHORT).show(); return }
        AlertDialog.Builder(this)
            .setMessage("Leaving without the exit code is recorded as \"Exited without a code\" with the time, and HR will see it. Use the exit code at the gate if you can.")
            .setPositiveButton("Leave anyway") { _, _ ->
                Shifts.leaveWithoutCode(this, "from the app"); refresh()
            }
            .setNegativeButton("Cancel", null).show()
    }

    private fun endShift(event: String) {
        if (prefs.shiftOn) prefs.log(if (prefs.mode() == FloorRules.Mode.SHIFT_ENDED) "Shift time over" else event)
        prefs.shiftOn = false
        prefs.shiftEndedAt = System.currentTimeMillis()
        prefs.breakUntil = 0
        UsageWatchService.stop(this)
        refresh()
    }

    private fun startScan() {
        scan.launch(
            ScanOptions()
                .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                .setPrompt("Point at the code on the gate or phone-area screen")
                .setBeepEnabled(false)
                .setOrientationLocked(false)
        )
    }

    private fun onCanteenCode(text: String) {
        Link.parsePairQr(text)?.let { qr -> pairWith(qr); return }
        val now = System.currentTimeMillis()
        // The current company secret, or the previous one for a short while after it changes.
        val reads = prefs.codeSecrets(now).map { BreakCode.read(it, text, now) }
        val (kind, result) = reads.firstOrNull { it.second == BreakCode.Result.OK }
            ?: reads.firstOrNull { it.second == BreakCode.Result.EXPIRED } ?: reads.first()
        when (result) {
            BreakCode.Result.OK -> when (
                // After the shift hours run out the shift still needs closing with the exit code.
                if (kind == BreakCode.Kind.EXIT && prefs.shiftOn) FloorRules.CodeAction.CHECK_OUT
                else FloorRules.onCode(kind!!, prefs.shiftOn && prefs.mode() != FloorRules.Mode.SHIFT_ENDED,
                    onBreak = prefs.mode() == FloorRules.Mode.ON_BREAK)) {
                FloorRules.CodeAction.END_BREAK -> endBreak("with the entry code")
                FloorRules.CodeAction.START_SHIFT -> startShift("entry_code")
                FloorRules.CodeAction.START_BREAK -> {
                    prefs.breakUntil = System.currentTimeMillis() + prefs.breakMinutes * 60_000L
                    prefs.log("Break started, ${prefs.breakMinutes} min")
                    Link.record(this, "break_started", org.json.JSONObject().put("minutes", prefs.breakMinutes))
                    Toast.makeText(this, "Break: all apps open for ${prefs.breakMinutes} minutes. Back early? Scan the entry code.", Toast.LENGTH_LONG).show()
                }
                FloorRules.CodeAction.CHECK_OUT -> {
                    Link.record(this, "checked_out", org.json.JSONObject().put("how", "exit_code"))
                    endShift("Checked out with the exit code")
                    Toast.makeText(this, "Checked out. Your phone is back to normal.", Toast.LENGTH_LONG).show()
                }
                FloorRules.CodeAction.ALREADY_ON -> Toast.makeText(this, "Your shift is already running.", Toast.LENGTH_SHORT).show()
                FloorRules.CodeAction.NO_SHIFT -> Toast.makeText(this, "No shift is running. Scan the entry code first.", Toast.LENGTH_SHORT).show()
            }
            BreakCode.Result.EXPIRED -> {
                prefs.log("Old code refused")
                AlertDialog.Builder(this).setMessage(
                    "That code is too old. Scan the screen directly, not a photo of it."
                ).setPositiveButton("OK", null).show()
            }
            BreakCode.Result.WRONG -> AlertDialog.Builder(this)
                .setMessage("That is not an Uptimo Floor code.").setPositiveButton("OK", null).show()
        }
        refresh()
    }

    /** Links this phone to a person in Uptimo from HR's "Link phone" QR. */
    private fun typeLinkCode() {
        if (prefs.linked) { Toast.makeText(this, "This phone is already linked.", Toast.LENGTH_SHORT).show(); return }
        val box = android.widget.EditText(this).apply { hint = "12-character code from HR"; isSingleLine = true }
        AlertDialog.Builder(this).setMessage("Type the code shown under the QR on HR's screen.").setView(box)
            .setPositiveButton("Link") { _, _ ->
                val qr = Link.parseTypedCode(box.text.toString(), prefs.serverUrl)
                if (qr == null) Toast.makeText(this, "That isn't a link code. It has 12 letters and numbers.", Toast.LENGTH_LONG).show()
                else pairWith(qr)
            }.setNegativeButton("Cancel", null).show()
    }

    private fun pairWith(qr: Link.PairQr) {
        Toast.makeText(this, "Linking to Uptimo…", Toast.LENGTH_SHORT).show()
        Thread {
            val err = Link.pair(this, qr)
            runOnUiThread {
                AlertDialog.Builder(this).setMessage(err ?: "Linked to Uptimo as ${prefs.personName}. Your shifts now start from the roster.")
                    .setPositiveButton("OK", null).show()
                refresh()
            }
        }.start()
    }

    private fun notAtWorkToday() {
        prefs.notAtWorkDay = Shifts.dayKey(System.currentTimeMillis())
        prefs.log("Not at work today")
        Link.record(this, "not_at_work_today")
        Toast.makeText(this, "Noted. Floor Mode stays off today.", Toast.LENGTH_SHORT).show()
        refresh()
    }

    private fun bluetoothAllowed(): Boolean {
        val p = if (Build.VERSION.SDK_INT >= 31) Manifest.permission.BLUETOOTH_SCAN else Manifest.permission.ACCESS_FINE_LOCATION
        return checkSelfPermission(p) == android.content.pm.PackageManager.PERMISSION_GRANTED
    }

    companion object {
        const val EXTRA_SCAN = "scan"
    }
}
