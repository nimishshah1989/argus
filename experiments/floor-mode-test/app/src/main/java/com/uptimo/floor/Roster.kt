package com.uptimo.floor

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Starts the shift at the roster time from Uptimo, whether or not the worker taps anything,
 * so switching Bluetooth off or ignoring the gate can't dodge it. No roster = tap or entry code.
 */
object Roster {
    private fun pending(c: Context) = PendingIntent.getBroadcast(c, 9, Intent(c, RosterReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun schedule(c: Context) {
        val p = Prefs(c)
        val am = c.getSystemService(AlarmManager::class.java) ?: return
        am.cancel(pending(c))
        val now = System.currentTimeMillis()
        val at = listOf(p.rosterStart, p.nextRosterStart).firstOrNull { it > now } ?: 0
        if (at > 0) try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
        } catch (e: SecurityException) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c)) }
        // A roster shift already running (phone linked mid-shift, or restarted): start it now.
        if (FloorRules.rosterMayStart(p.rosterStart, p.rosterEnd, now, p.shiftEndedAt)) startFromRoster(c)
    }

    fun startFromRoster(c: Context) {
        val p = Prefs(c)
        if (p.deviceToken.isEmpty() || p.notAtWorkDay == Shifts.dayKey(System.currentTimeMillis())) return
        if (p.shiftOn && p.mode() != FloorRules.Mode.SHIFT_ENDED) return
        val now = System.currentTimeMillis()
        if (p.rosterStart in 1..now && p.shiftEndedAt >= p.rosterStart) return
        Shifts.start(c, "roster")
    }
}

class RosterReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Link.fetchConfigSoon(context)
        Roster.startFromRoster(context)
    }
}
