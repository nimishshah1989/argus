package com.uptimo.floor

import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

/** Test settings. In a real build these come from the company's Uptimo setup. */
class SettingsActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = Prefs(this)
        val ui = Ui(this)
        fun field(label: String, value: String, number: Boolean = false): EditText {
            ui.body(label)
            return EditText(this).apply {
                setText(value)
                if (number) inputType = InputType.TYPE_CLASS_NUMBER
                ui.column.addView(this)
            }
        }
        ui.heading("Settings (test)")
        val url = field("Uptimo address", p.uptimoUrl)
        val brk = field("Break length, minutes (1 to 60)", p.breakMinutes.toString(), number = true)
        val hours = field("Shift length, hours (1 to 16)", p.shiftHours.toString(), number = true)
        ui.body("Company settings (test). In the real product these come from Uptimo, not the phone.")
        fun toggle(label: String, on: Boolean, set: (Boolean) -> Unit) =
            ui.button("$label: ${if (on) "ON" else "OFF"} (tap to change)") { set(!on); p.log("Setting: $label ${if (!on) "on" else "off"}"); recreate() }
        toggle("SMS allowed on the floor", p.allowSms) { p.allowSms = it }
        toggle("Camera allowed inside Uptimo", p.cameraInUptimo) { p.cameraInUptimo = it }
        toggle("Phone area opens by itself (Bluetooth beacon)", p.autoPhoneArea) { p.autoPhoneArea = it }
        val hostsF = field("Other approved web addresses for the locked window (e.g. erp.example.com)", p.webHostsText)
        val allowF = field("Allowed on the floor (package names). The phone's own dialer, home screen and keyboard are always allowed; SMS apps follow the switch above.", p.allowText)
        val grace = field("Seconds after leaving the phone area before the block returns (10 to 120)", p.graceSeconds.toString(), number = true)
        val rssi = field("Weakest phone-area signal that counts, in dBm (-100 to -40; nearer zero = must stand closer)", p.rssiMin.toString())
        val ib = if (BuildConfig.ACCEPT_IBEACON)
            field("Test only: iPhone beacon ID (the UUID the iPhone beacon app shows; empty = off)", p.ibeaconUuid) else null
        val secret = field("Company secret (same on the beacon phone and the canteen screen)", p.canteenSecret)
        ui.button("Save") {
            val u = url.text.toString().trim()
            if (!u.startsWith("https://")) {
                Toast.makeText(this, "The address must start with https://", Toast.LENGTH_LONG).show()
                return@button
            }
            p.uptimoUrl = u
            p.breakMinutes = (brk.text.toString().toIntOrNull() ?: 10).coerceIn(1, 60)
            p.shiftHours = (hours.text.toString().toIntOrNull() ?: 12).coerceIn(1, 16)
            p.allowText = allowF.text.toString()
            p.webHostsText = hostsF.text.toString()
            if (ib != null) {
                val t = ib.text.toString()
                if (t.isNotBlank() && BeaconCode.parseUuid(t) == null) {
                    Toast.makeText(this, "That iPhone beacon ID isn't a valid UUID", Toast.LENGTH_LONG).show(); return@button
                }
                p.ibeaconUuid = t
            }
            p.graceSeconds = (grace.text.toString().toIntOrNull() ?: 30).coerceIn(10, 120)
            p.rssiMin = (rssi.text.toString().toIntOrNull() ?: -85).coerceIn(-100, -40)
            p.canteenSecret = secret.text.toString().ifBlank { Prefs.DEFAULT_SECRET }
            p.log("Settings changed")
            finish()
        }
        setContentView(ui.root)
    }
}
