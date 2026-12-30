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

    /**
     * Ends the shift without the exit code. Reachable from the app and from the cover itself, so a
     * phone can never be locked up by a cover that won't come down (Android 10 emulator, 29 Dec).
     */
    fun leaveWithoutCode(c: Context, where: String) {
        val p = Prefs(c)
        if (!p.shiftOn) return
        if (p.mode() != FloorRules.Mode.SHIFT_ENDED) {
            Link.record(c, "exited_without_code")
            p.log("Exited without a code ($where)")
        } else p.log("Shift time over")
        p.shiftOn = false
        p.shiftEndedAt = System.currentTimeMillis()
        p.breakUntil = 0
        UsageWatchService.stop(c)
    }
}
