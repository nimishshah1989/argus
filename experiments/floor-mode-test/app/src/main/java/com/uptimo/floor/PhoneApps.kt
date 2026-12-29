package com.uptimo.floor

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.provider.Settings

/**
 * The phone's own calling, SMS, home-screen and keyboard apps, which stay open on the floor.
 *
 * Until 0.5.2 this trusted EVERY app that says it can handle "send SMS" or "dial": WhatsApp says it
 * can send SMS, so it was let through whenever SMS was allowed (seen on a tester's phone, 29 Dec).
 * Now only the phone's chosen default apps and the phone maker's own (system) apps count;
 * an app installed from the Play Store never gets in by claiming to be a dialer or SMS app.
 */
class PhoneApps(
    val sms: Set<String>,
    val dialers: Set<String>,
    /** A Play Store calling app set as default (e.g. Truecaller): open only while a call rings or is on. */
    val callOnlyDialer: String?,
    val homeAndKeyboards: Set<String>,
    /** Defaults that are NOT the phone maker's own app (e.g. a Play Store dialer set as default). */
    val outsideDefaults: List<String>,
) {
    companion object {
        @Volatile private var cached: PhoneApps? = null
        @Volatile private var cachedAt = 0L

        /** Recomputed at most once a minute, so a changed default app is picked up within a minute. */
        fun get(c: Context, now: Long = System.currentTimeMillis()): PhoneApps {
            cached?.let { if (now - cachedAt < 60_000) return it }
            return compute(c).also { cached = it; cachedAt = now }
        }

        fun compute(c: Context): PhoneApps {
            val pm = c.packageManager
            fun isSystem(pkg: String) = try {
                pm.getApplicationInfo(pkg, 0).flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
            } catch (e: Exception) { false }
            fun handlers(i: Intent) = pm.queryIntentActivities(i, 0).map { it.activityInfo.packageName }.distinct()
            fun defaultFor(i: Intent) = pm.resolveActivity(i, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)
                ?.activityInfo?.packageName?.takeIf { it != "android" }

            val telecom = c.getSystemService(android.telecom.TelecomManager::class.java)
            val defaultDialer = try { telecom?.defaultDialerPackage } catch (e: Exception) { null }
            val systemDialer = try { telecom?.systemDialerPackage } catch (e: Exception) { null }
            val defaultSms = try { android.provider.Telephony.Sms.getDefaultSmsPackage(c) } catch (e: Exception) { null }
            val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            val defaultHome = defaultFor(home)
            val imm = c.getSystemService(android.view.inputmethod.InputMethodManager::class.java)
            val keyboards = imm?.enabledInputMethodList?.map { it.packageName } ?: emptyList()

            val sms = FloorRules.trustedApps(FloorRules.smsApps, listOfNotNull(defaultSms), emptyList(), ::isSystem)
            val (dialers, callOnly) = FloorRules.dialerRoles(defaultDialer, systemDialer, ::isSystem)
            val launchers = FloorRules.realLaunchers(
                FloorRules.trustedApps(emptySet(), listOfNotNull(defaultHome), handlers(home), ::isSystem).toList(),
                handlers(Intent(Settings.ACTION_SETTINGS)).toSet())
            // The keyboard itself is never covered (it isn't a screen of its own). Only the maker's
            // own keyboard apps may open their settings screens; a Play Store keyboard's screens are covered.
            val kb = FloorRules.trustedApps(emptySet(), emptyList(), keyboards, ::isSystem)
            val outside = listOfNotNull(defaultSms, defaultHome).distinct().filter { !isSystem(it) }
            return PhoneApps(sms, dialers, callOnly, (launchers + kb) - sms, outside)
        }

        /** Phone maker's own apps among [pkgs] (file pickers, the camera Uptimo opens). */
        fun systemOnly(c: Context, pkgs: Collection<String>): Set<String> = pkgs.filter {
            try { c.packageManager.getApplicationInfo(it, 0).flags and
                (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0 } catch (e: Exception) { false }
        }.toSet()
    }
}
