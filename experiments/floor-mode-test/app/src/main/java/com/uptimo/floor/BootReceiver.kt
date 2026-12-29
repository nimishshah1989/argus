package com.uptimo.floor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** After a restart in the middle of a shift, Floor Mode starts again by itself. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val p = Prefs(context)
        p.log("Phone restarted")
        Link.record(context, "phone_restarted")
        Roster.schedule(context)
        val mode = p.mode()
        if (mode != FloorRules.Mode.OFF && mode != FloorRules.Mode.SHIFT_ENDED) {
            UsageWatchService.start(context)
        }
    }
}
