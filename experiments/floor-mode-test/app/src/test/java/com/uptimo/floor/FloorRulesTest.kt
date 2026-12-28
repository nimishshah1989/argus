package com.uptimo.floor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FloorRulesTest {
    private val start = 1_000_000_000L
    private val hour = 3_600_000L
    private fun s(on: Boolean = true, breakUntil: Long = 0) = FloorRules.State(on, start, 12, breakUntil)
    private fun m(now: Long, beacon: Long = 0, st: FloorRules.State = s()) = FloorRules.mode(st, now, beacon, 30_000)

    @Test fun noShiftMeansNothingBlocked() = assertEquals(FloorRules.Mode.OFF, m(start, st = s(on = false)))
    @Test fun floorBlocks() = assertEquals(FloorRules.Mode.BLOCKING, m(start + hour))
    @Test fun beaconOpensEverything() = assertEquals(FloorRules.Mode.PHONE_AREA, m(start + hour, beacon = start + hour - 5_000))
    @Test fun blockReturnsAfterGrace() = assertEquals(FloorRules.Mode.BLOCKING, m(start + hour, beacon = start + hour - 30_000))
    @Test fun beaconFromTheFutureIgnored() = assertEquals(FloorRules.Mode.BLOCKING, m(start + hour, beacon = start + hour + 60_000))
    @Test fun noBeaconAtHomeStillOffOutsideShift() =
        assertEquals(FloorRules.Mode.OFF, m(start, beacon = start - 1000, st = s(on = false)))
    @Test fun qrBreakStillWorksAsFallback() =
        assertEquals(FloorRules.Mode.ON_BREAK, m(start + hour, st = s(breakUntil = start + 2 * hour)))
    @Test fun endsAfterShiftLength() = assertEquals(FloorRules.Mode.SHIFT_ENDED, m(start + 12 * hour, beacon = start + 12 * hour))
    @Test fun parsesLists() = assertEquals(listOf("a.b", "c.d"), FloorRules.parsePackages(" a.b, c.d\nc.d "))

    private val self = "com.uptimo.floor.test"
    // SMS switch on (the default): SMS apps join the allowed list through allowedNow.
    private fun cover(vararg visible: String, pass: Long = 0, now: Long = 100, sms: Boolean = true) = FloorRules.shouldCover(
        visible.toSet(), self, FloorRules.allowedNow(FloorRules.defaultAllow.toSet(), sms, FloorRules.smsApps), setOf("com.android.launcher3", "com.vivo.sms"),
        setOf("com.android.camera2"), pass, now,
    )

    @Test fun onlyCallsSmsAndUptimoOpen() {
        assertFalse(cover("com.google.android.dialer"))
        assertFalse(cover("com.samsung.android.incallui"))
        assertFalse(cover("com.android.phone")) // emergency dialer
        assertFalse(cover("com.google.android.apps.messaging"))
        assertFalse(cover("com.vivo.sms")) // found on the phone
        assertFalse(cover("com.android.launcher3"))
        assertFalse(cover(self))
        assertFalse(cover("com.android.systemui"))
        assertFalse(cover())
    }

    @Test fun everythingElseCovered() {
        for (p in listOf("com.whatsapp", "com.android.chrome", "com.instagram.android", "com.android.settings",
            "com.android.vending", "com.phonepe.app", "com.some.unknown.app")) assertTrue(p, cover(p))
    }

    @Test fun splitScreenWithABlockedAppIsCovered() = assertTrue(cover("com.google.android.dialer", "com.whatsapp"))

    @Test fun cameraOnlyRightAfterUptimoOpensIt() {
        assertTrue(cover("com.android.camera2"))
        assertFalse(cover("com.android.camera2", pass = 200, now = 100))
        assertTrue(cover("com.android.camera2", pass = 200, now = 300))
    }

    @Test fun visibleSetTracksResumeAndStop() {
        val ev = FloorRules.Ev.RESUMED; val st = FloorRules.Ev.STOPPED
        val v = FloorRules.visibleAfter(setOf("launcher"), listOf("launcher" to st, "a" to ev, "b" to ev, "a" to st))
        assertEquals(setOf("b"), v)
    }

    @Test fun noWhatsappOrPaymentOnDefaultList() {
        assertFalse("com.whatsapp" in FloorRules.defaultAllow)
        assertFalse(FloorRules.paymentApps.any { it.second in FloorRules.defaultAllow })
    }

    @Test fun codesDoTheRightThing() {

        assertEquals(FloorRules.CodeAction.START_SHIFT, FloorRules.onCode(BreakCode.Kind.ENTRY, false))
        assertEquals(FloorRules.CodeAction.ALREADY_ON, FloorRules.onCode(BreakCode.Kind.ENTRY, true))
        assertEquals(FloorRules.CodeAction.START_BREAK, FloorRules.onCode(BreakCode.Kind.BREAK, true))
        assertEquals(FloorRules.CodeAction.NO_SHIFT, FloorRules.onCode(BreakCode.Kind.BREAK, false))
        assertEquals(FloorRules.CodeAction.CHECK_OUT, FloorRules.onCode(BreakCode.Kind.EXIT, true))
        assertEquals(FloorRules.CodeAction.NO_SHIFT, FloorRules.onCode(BreakCode.Kind.EXIT, false))
        assertEquals(FloorRules.CodeAction.END_BREAK, FloorRules.onCode(BreakCode.Kind.ENTRY, true, onBreak = true))
        assertEquals(FloorRules.CodeAction.CHECK_OUT, FloorRules.onCode(BreakCode.Kind.EXIT, true, onBreak = true))
    }

    @Test fun settingsLockedDuringShiftOnly() {
        assertTrue(FloorRules.settingsLocked(FloorRules.Mode.BLOCKING))
        assertTrue(FloorRules.settingsLocked(FloorRules.Mode.ON_BREAK))
        assertTrue(FloorRules.settingsLocked(FloorRules.Mode.PHONE_AREA))
        assertFalse(FloorRules.settingsLocked(FloorRules.Mode.OFF))
        assertFalse(FloorRules.settingsLocked(FloorRules.Mode.SHIFT_ENDED))
    }

    @Test fun lockedWindowOnlyOpensApprovedAddresses() {
        val hosts = FloorRules.approvedHosts("demo.uptimo.parallaxindia.com", "https://erp.example.com/login, Intranet.Example.com")
        assertTrue(FloorRules.webAllowed("https", "demo.uptimo.parallaxindia.com", hosts))
        assertTrue(FloorRules.webAllowed("https", "erp.example.com", hosts))
        assertTrue(FloorRules.webAllowed("https", "intranet.example.com", hosts))
        assertFalse(FloorRules.webAllowed("https", "www.youtube.com", hosts))
        assertFalse(FloorRules.webAllowed("http", "erp.example.com", hosts))
        assertFalse(FloorRules.webAllowed("https", null, hosts))
    }

    @Test fun splashToMainScreenStaysCovered() {
        // Emulator, 28 Dec: Calendar went launch screen -> main screen and escaped the cover.
        val ev = FloorRules.Ev.RESUMED; val st = FloorRules.Ev.STOPPED
        val splash = FloorRules.screenKey("com.whatsapp", "Splash"); val main = FloorRules.screenKey("com.whatsapp", "Main")
        val v = FloorRules.visibleAfter(setOf(), listOf(splash to ev, main to ev, splash to st))
        assertEquals(setOf("com.whatsapp"), FloorRules.packagesOf(v))
        assertTrue(cover(*FloorRules.packagesOf(v).toTypedArray()))
        val gone = FloorRules.visibleAfter(v, listOf(FloorRules.screenKey("com.android.launcher3", "Home") to ev, main to st))
        assertEquals(setOf("com.android.launcher3"), FloorRules.packagesOf(gone))
    }

    @Test fun settingsIsNotTreatedAsAHomeScreen() {
        // Android lists Settings' fallback home among home screens (emulator, 28 Dec).
        val l = FloorRules.realLaunchers(listOf("com.google.android.apps.nexuslauncher", "com.android.settings", "com.miui.securitycenter"),
            setOf("com.miui.securitycenter"))
        assertEquals(setOf("com.google.android.apps.nexuslauncher"), l)
    }

    @Test fun secondCopyOfTheSameScreenStaysCovered() {
        // Calendar opened a second copy of its screen: "new resumed, old stopped", same name (emulator, 28 Dec).
        val cal = FloorRules.screenKey("com.google.android.calendar", "AllInOne")
        val ev = FloorRules.Ev.RESUMED; val st = FloorRules.Ev.STOPPED
        val batch = listOf(cal to ev, cal to st)
        val v = FloorRules.visibleAfter(setOf(cal), batch)
        val last = FloorRules.lastResumed(cal, batch)
        assertEquals(setOf("com.google.android.calendar"), FloorRules.onScreen(v, last))
        // Leaving for the home screen really clears it.
        val home = FloorRules.screenKey("com.android.launcher3", "Home")
        val b2 = listOf(home to ev, cal to st)
        assertEquals(setOf("com.android.launcher3"),
            FloorRules.onScreen(FloorRules.visibleAfter(v, b2), FloorRules.lastResumed(last, b2)))
    }

    @Test fun smsSwitchOffCoversMessages() {
        assertTrue(cover("com.google.android.apps.messaging", sms = false))
        assertFalse(cover("com.google.android.apps.messaging", sms = true))
    }

    @Test fun smsIsNotInTheFixedListSoTheSwitchWorks() {
        assertTrue(FloorRules.smsApps.none { it in FloorRules.defaultAllow })
        assertTrue("com.google.android.apps.messaging" in FloorRules.smsApps)
    }

    @Test fun cameraInsideSmsIsCoveredOnlyWhenUnlocked() {
        val sms = setOf("com.google.android.apps.messaging")
        val self = "com.uptimo.floor.test"
        assertTrue(FloorRules.coverForCamera(true, false, sms, self, sms, false))
        assertFalse(FloorRules.coverForCamera(false, false, sms, self, sms, false))
        assertFalse(FloorRules.coverForCamera(true, true, sms, self, sms, false))   // lock screen: can't draw there
        assertFalse(FloorRules.coverForCamera(true, false, setOf(self), self, sms, false)) // our own scanner
        assertFalse(FloorRules.coverForCamera(true, false, sms, self, sms, true))  // Uptimo photo pass
        assertFalse(FloorRules.coverForCamera(true, false, setOf("com.android.launcher3"), self, sms, false))
    }

    @Test fun offGapIsReportedOnlyWhenLong() {
        assertEquals(40_000L, FloorRules.offGapMs(1_000, 41_000))
        assertEquals(null, FloorRules.offGapMs(1_000, 3_000))
        assertEquals(null, FloorRules.offGapMs(0, 99_000))
    }
}
