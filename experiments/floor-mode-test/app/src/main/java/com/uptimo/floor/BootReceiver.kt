package com.uptimo.floor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** After a restart or an app update in the middle of a shift, Floor Mode starts again by itself. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val p = Prefs(context)
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED -> { p.log("Phone restarted"); Link.record(context, "phone_restarted") }
            // An app update stops the running service; start again at once (was off ~27 s, 29 Dec).
            Intent.ACTION_MY_PACKAGE_REPLACED -> p.log("Uptimo Floor updated")
            else -> return
        }
        Roster.schedule(context)
        val mode = p.mode()
        if (mode != FloorRules.Mode.OFF && mode != FloorRules.Mode.SHIFT_ENDED) {
            UsageWatchService.start(context)
        }
    }
}
