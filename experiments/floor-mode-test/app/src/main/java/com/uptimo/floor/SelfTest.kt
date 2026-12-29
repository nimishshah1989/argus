package com.uptimo.floor

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.view.WindowManager

/**
 * Proves, on this phone, that Floor Mode can do its job before a shift counts as protected.
 * Works the same on any brand: it checks what Android actually lets the app do, not the model.
 * It can't prove the future (a battery saver killing the app later, or a system page that hides
 * every app's cover); those are caught by the heartbeat and the log instead.
 */
class SelfTest(private val c: Context) {

    data class Check(val key: String, val name: String, val ok: Boolean, val fix: String)

    fun run(done: (List<Check>) -> Unit) {
        val checks = mutableListOf<Check>()
        checks += Check("android_version", "Android ${Build.VERSION.RELEASE} is supported (10 or newer)", Build.VERSION.SDK_INT >= MIN_SDK,
            "This phone is too old for Floor Mode. Use the locker.")
        checks += Check("usage_access", "Can see which app is open", seesOwnScreen(),
            "Setup step 1: allow Usage access.")
        checks += Check("dnd", "Do Not Disturb works", c.getSystemService(NotificationManager::class.java).isNotificationPolicyAccessGranted,
            "Setup step 4: allow Do Not Disturb access.")
        checks += Check("battery", "Battery saver won't stop it", c.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(c.packageName),
            "Setup step 5: set battery to Unrestricted / Don't optimise.")
        val am = c.getSystemService(AlarmManager::class.java)
        checks += Check("exact_alarm", "Restarts itself if stopped", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms(),
            "Allow \"Alarms and reminders\" for Uptimo Floor in App info.")
        checks += Check("notification_access", "Holds back notifications from blocked apps", FloorNotifications.granted(c),
            "Setup step 6: allow Notification access.")
        checks += Check("media_access", "Notices screenshots and photos", mediaAllowed(c),
            "Setup step 3: allow Photos and videos (all, not selected ones).")
        val spaces = (c.getSystemService(android.os.UserManager::class.java)?.userProfiles?.size ?: 1)
        checks += Check("second_app_space", "No second app space (dual apps, clone, secure folder, work profile)", spaces <= 1,
            "This phone has a second app space. Apps there can't be blocked; remove it or use the locker.")
        testCovers { n, total ->
            checks += Check("overlay", "Can cover every screen ($n of $total)", total > 0 && n == total,
                if (!Settings.canDrawOverlays(c)) "Setup step 2: allow Display over other apps."
                else "A screen refused the cover. This phone needs the locker.")
            done(checks)
        }
    }

    /** Usage access really works if Android reports Uptimo Floor itself on screen just now. */
    private fun seesOwnScreen(): Boolean {
        if (!UsageWatchService.hasUsageAccess(c)) return false
        val usm = c.getSystemService(UsageStatsManager::class.java) ?: return false
        val now = System.currentTimeMillis()
        val ev = usm.queryEvents(now - 10 * 60_000, now)
        val e = UsageEvents.Event()
        while (ev.hasNextEvent()) {
            ev.getNextEvent(e)
            if (e.packageName == c.packageName && e.eventType == UsageEvents.Event.ACTIVITY_RESUMED) return true
        }
        return false
    }

    /** Puts an invisible test cover on every display and counts the ones that really attached. */
    private fun testCovers(done: (Int, Int) -> Unit) {
        val dm = c.getSystemService(android.hardware.display.DisplayManager::class.java)
        val displays = dm?.displays?.filter { it.state != android.view.Display.STATE_OFF } ?: emptyList()
        if (!Settings.canDrawOverlays(c)) { done(0, displays.size); return }
        val added = mutableListOf<Pair<WindowManager, View>>()
        for (d in displays) {
            val ctx = if (d.displayId == android.view.Display.DEFAULT_DISPLAY) c.applicationContext else c.createDisplayContext(d)
            val wm = ctx.getSystemService(WindowManager::class.java) ?: continue
            val v = View(ctx)
            val lp = WindowManager.LayoutParams(1, 1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSPARENT)
            try { wm.addView(v, lp); added += wm to v } catch (e: RuntimeException) {}
        }
        Handler(Looper.getMainLooper()).postDelayed({
            val ok = added.count { it.second.isAttachedToWindow && it.second.windowToken != null }
            for ((wm, v) in added) try { wm.removeView(v) } catch (e: RuntimeException) {}
            done(ok, displays.size)
        }, 600)
    }

    companion object {
        /** Full access to photos and videos: Android 14's "selected photos only" hides new screenshots. */
        fun mediaAllowed(c: Context): Boolean = if (Build.VERSION.SDK_INT >= 33)
            c.checkSelfPermission(android.Manifest.permission.READ_MEDIA_IMAGES) == android.content.pm.PackageManager.PERMISSION_GRANTED
        else c.checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED

        /** Android 10: first version that reports when a screen stops, which blocking relies on. */
        const val MIN_SDK = 29
    }
}
