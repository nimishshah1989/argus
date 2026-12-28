package com.uptimo.floor

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import android.view.WindowManager
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Test setup only: turns a spare Android phone into the phone-area beacon, so no hardware has
 * to be bought for the first trial. Keep this screen open with the phone on a charger.
 * The code inside changes every 30 seconds, so the advertisement restarts each window.
 */
class BeaconActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var line: TextView
    private var advertising = false

    private val callback = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) { line.text = "Sending the phone-area signal. Keep this screen open." }
        override fun onStartFailure(errorCode: Int) { line.text = "This phone can't send the signal (error $errorCode). Try another phone." }
    }

    private val refresh = object : Runnable {
        override fun run() {
            restart()
            val msLeft = BreakCode.WINDOW_SECONDS * 1000 - System.currentTimeMillis() % (BreakCode.WINDOW_SECONDS * 1000)
            handler.postDelayed(this, msLeft + 50)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val ui = Ui(this)
        ui.heading("Phone-area beacon (test)")
        ui.body("Put this phone in the phone area, on a charger, with this screen open. Workers' phones that hear it open everything. Move it or turn it down if the floor next door also unlocks.")
        line = ui.body("Starting…")
        setContentView(ui.root)
    }

    override fun onResume() { super.onResume(); handler.post(refresh) }

    override fun onPause() {
        handler.removeCallbacks(refresh)
        stop()
        super.onPause()
    }

    @SuppressLint("MissingPermission")
    private fun restart() {
        stop()
        val adv = getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeAdvertiser
        if (adv == null) { line.text = "Bluetooth is off, or this phone can't send the signal."; return }
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
            .setConnectable(false)
            .build()
        val payload = BeaconCode.payloadNow(Prefs(this).canteenSecret, System.currentTimeMillis())
        val data = AdvertiseData.Builder()
            .setIncludeDeviceName(false)
            .addServiceData(ParcelUuid(BeaconCode.SERVICE), payload)
            .build()
        try { adv.startAdvertising(settings, data, callback); advertising = true }
        catch (e: SecurityException) { line.text = "Allow \"Nearby devices\" for this app first (main screen)." }
    }

    @SuppressLint("MissingPermission")
    private fun stop() {
        if (!advertising) return
        advertising = false
        try { getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeAdvertiser?.stopAdvertising(callback) }
        catch (e: RuntimeException) {}
    }
}
