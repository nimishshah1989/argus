package com.uptimo.floor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * TEST BUILD ONLY. Lets an emulator test hand the app a gate code's text as if it had been scanned
 * (emulators have no camera). Protected by android.permission.DUMP, which only adb's shell holds;
 * no app on the phone can send it. The code must still be a valid, current code.
 * adb shell am broadcast -n com.uptimo.floor.test/com.uptimo.floor.TestCodeReceiver --es text "UPTIMO-BREAK:..."
 */
class TestCodeReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val text = i.getStringExtra("text") ?: return
        pending = text
        c.startActivity(Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }
    companion object { @Volatile var pending: String? = null }
}
