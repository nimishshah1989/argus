package com.uptimo.floor

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 29 Dec: WhatsApp stayed open on the floor because it says it can send SMS. */
class PhoneAppsRuleTest {
    private val system = setOf("com.android.mms", "com.lge.launcher3", "com.google.android.inputmethod.latin", "com.android.dialer")
    private fun isSystem(p: String) = p in system

    @Test fun whatsappSayingItSendsSmsIsNotTrusted() {
        val sms = FloorRules.trustedApps(FloorRules.smsApps, listOf("com.android.mms"),
            listOf("com.android.mms", "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger"), ::isSystem)
        assertTrue("com.android.mms" in sms)
        assertFalse("com.whatsapp" in sms); assertFalse("com.whatsapp.w4b" in sms); assertFalse("org.telegram.messenger" in sms)
    }

    @Test fun appsSayingTheyDialAreNotTrustedUnlessDefault() {
        val d = FloorRules.trustedApps(FloorRules.knownDialers, listOf("com.android.dialer"),
            listOf("com.android.dialer", "com.truecaller", "com.whatsapp", "com.lge.voicecall"), ::isSystem, systemHandlersToo = false)
        assertTrue("com.android.dialer" in d)
        assertFalse("com.truecaller" in d); assertFalse("com.whatsapp" in d)
        // Truecaller chosen by the owner as the phone's calling app: calls must work, so it is trusted (and flagged by the self-test).
        assertTrue("com.truecaller" in FloorRules.trustedApps(FloorRules.knownDialers, listOf("com.truecaller"), emptyList(), ::isSystem))
    }

    @Test fun onlyOwnOrDefaultHomeScreens() {
        val h = FloorRules.trustedApps(emptySet(), emptyList(), listOf("com.lge.launcher3", "com.teslacoilsw.launcher"), ::isSystem)
        assertTrue("com.lge.launcher3" in h); assertFalse("com.teslacoilsw.launcher" in h)
    }

    @Test fun playStoreKeyboardNotTrustedUnlessInUse() {
        val k = FloorRules.trustedApps(emptySet(), listOf("com.google.android.inputmethod.latin"),
            listOf("com.google.android.inputmethod.latin", "com.some.gifkeyboard"), ::isSystem)
        assertFalse("com.some.gifkeyboard" in k)
    }
}
