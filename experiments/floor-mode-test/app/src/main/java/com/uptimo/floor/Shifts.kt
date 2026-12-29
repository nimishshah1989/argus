package com.uptimo.floor

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Shift start and end in one place, so the log and Uptimo always get the same events. */
object Shifts {
    fun dayKey(ms: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(ms))

    fun start(c: Context, how: String) {
        val p = Prefs(c)
        val now = System.currentTimeMillis()
        p.shiftOn = true
        p.shiftStartedAt = now
        // Roster shifts run to their roster end; otherwise the company's shift length.
        p.shiftEndsAt = if (how == "roster" && p.rosterEnd > now) p.rosterEnd else 0
        p.breakUntil = 0
        p.offNoticeLogged = false
        p.lastAlive = now
        p.exitCheckedAt = now
        p.log("Shift started " + when (how) { "tap" -> "by tap"; "entry_code" -> "by entry code"; else -> "by roster" })
        Link.record(c, "shift_started", JSONObject().put("how", how))
        UsageWatchService.start(c)
    }
}
