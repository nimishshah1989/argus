package com.uptimo.floor

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * On the floor, notifications from blocked apps are snoozed, not read: WhatsApp's "reply" box,
 * call buttons and chat bubbles live in the notification, and the notification shade is drawn by
 * Android itself, where no app can put a cover. Snoozed notifications come back by themselves;
 * this re-snoozes them in 10-minute steps while blocking lasts, so they return soon after a break
 * or the end of the shift. Only the app name is looked at, never the text.
 */
class FloorNotifications : NotificationListenerService() {

    override fun onListenerConnected() {
        // After a force stop Android cancels our alarms but re-binds this listener, so this is the
        // first chance to bring blocking back mid-shift (30 Dec: silent for 8 min after a force stop).
        val p = Prefs(this)
        val mode = p.mode()
        if (mode != FloorRules.Mode.OFF && mode != FloorRules.Mode.SHIFT_ENDED) {
            try { UsageWatchService.start(this); Watchdog.arm(this) }
            catch (e: RuntimeException) { p.log("Could not restart Floor Mode after it was stopped: ${e.javaClass.simpleName}") }
        }
        sweep()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (shouldSnooze(sbn)) snooze(sbn)
    }

    private fun shouldSnooze(sbn: StatusBarNotification): Boolean {
        val p = Prefs(this)
        if (p.mode() != FloorRules.Mode.BLOCKING) return false
        val pkg = sbn.packageName
        if (pkg == packageName || pkg == "android" || pkg in FloorRules.neverCover) return false
        // A Play Store calling app (e.g. Truecaller): its call and missed-call notices stay, the rest wait.
        val callOnly = PhoneApps.get(this).callOnlyDialer
        if (pkg == callOnly) return sbn.notification.category !in setOf(android.app.Notification.CATEGORY_CALL, "missed_call")
        return pkg !in allowedHere(p)
    }

    private fun snooze(sbn: StatusBarNotification) {
        try { snoozeNotification(sbn.key, SNOOZE_MS) } catch (e: RuntimeException) {}
        Prefs(this).logAtMostEvery("snooze", 600_000, "Notifications from blocked apps held back (shown once per 10 min)")
    }

    /** Snoozes everything from blocked apps that is already showing (shift start, break over). */
    fun sweep() {
        try { activeNotifications?.filter { shouldSnooze(it) }?.forEach { snooze(it) } } catch (e: RuntimeException) {}
    }

    private fun allowedHere(p: Prefs): Set<String> {
        val apps = PhoneApps.get(this)
        return FloorRules.allowedNow(p.allow, p.allowSms, apps.sms) + apps.dialers
    }

    override fun onCreate() { super.onCreate(); instance = this }
    override fun onDestroy() { if (instance === this) instance = null; super.onDestroy() }

    companion object {
        private const val SNOOZE_MS = 10 * 60_000L
        @Volatile var instance: FloorNotifications? = null

        fun granted(c: android.content.Context): Boolean =
            androidx.core.app.NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.packageName)
    }
}
