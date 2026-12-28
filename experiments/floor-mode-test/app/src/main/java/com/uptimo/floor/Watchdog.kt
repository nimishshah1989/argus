package com.uptimo.floor

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Brings Floor Mode back if it is killed mid-shift. Android 13+ lets anyone stop an app from
 * the pull-down menu ("Active apps", Stop); Google's page on that button says alarms still go
 * off afterwards, so while a shift runs an alarm is always set about 30 s ahead and pushed
 * back every 20 s. If the app is killed, the alarm fires and starts it again.
 */
object Watchdog {
    private const val AHEAD_MS = 30_000L

    private fun pending(c: Context) = PendingIntent.getBroadcast(
        c, 7, Intent(c, WatchdogReceiver::class.java),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun arm(c: Context) {
        val am = c.getSystemService(AlarmManager::class.java) ?: return
        val at = System.currentTimeMillis() + AHEAD_MS
        val exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
        } catch (e: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c))
        }
    }

    fun cancel(c: Context) {
        c.getSystemService(AlarmManager::class.java)?.cancel(pending(c))
    }
}

class WatchdogReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val mode = Prefs(context).mode()
        if (mode == FloorRules.Mode.OFF || mode == FloorRules.Mode.SHIFT_ENDED) return
        try { UsageWatchService.start(context) }
        catch (e: RuntimeException) { Prefs(context).log("Could not restart Floor Mode by itself: ${e.javaClass.simpleName}") }
        Watchdog.arm(context)
    }
}
