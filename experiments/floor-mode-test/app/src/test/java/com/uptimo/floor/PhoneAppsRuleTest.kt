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

    @Test fun appsSayingTheyDialAreNotTrusted() {
        val (d, callOnly) = FloorRules.dialerRoles("com.android.dialer", "com.android.dialer", ::isSystem)
        assertTrue("com.android.dialer" in d)
        assertFalse("com.truecaller" in d); assertFalse("com.whatsapp" in d); org.junit.Assert.assertNull(callOnly)
    }

    @Test fun onlyOwnOrDefaultHomeScreens() {
        val h = FloorRules.trustedApps(emptySet(), emptyList(), listOf("com.lge.launcher3", "com.teslacoilsw.launcher"), ::isSystem)
        assertTrue("com.lge.launcher3" in h); assertFalse("com.teslacoilsw.launcher" in h)
    }

    @Test fun playStoreKeyboardScreensNotTrusted() {
        val k = FloorRules.trustedApps(emptySet(), emptyList(),
            listOf("com.google.android.inputmethod.latin", "com.some.gifkeyboard"), ::isSystem)
        assertTrue("com.google.android.inputmethod.latin" in k); assertFalse("com.some.gifkeyboard" in k)
    }
}

class PhoneAppsRuleTest2 {
    @Test fun preinstalledWhatsappOrFacebookNeverTrusted() {
        val sys = { _: String -> true } // maker preinstalled everything as system apps
        val sms = FloorRules.trustedApps(FloorRules.smsApps, listOf("com.whatsapp"), listOf("com.whatsapp", "com.facebook.orca"), sys)
        assertFalse("com.whatsapp" in sms); assertFalse("com.facebook.orca" in sms)
        val home = FloorRules.trustedApps(emptySet(), listOf("com.facebook.katana"), listOf("com.facebook.katana"), sys)
        assertFalse("com.facebook.katana" in home)
        val (d, callOnly) = FloorRules.dialerRoles("com.whatsapp", "com.android.dialer", sys)
        assertFalse("com.whatsapp" in d); org.junit.Assert.assertNull(callOnly)
    }

    @Test fun truecallerAsDefaultOpensOnlyDuringCalls() {
        val sys = { p: String -> p == "com.android.dialer" }
        val (d, callOnly) = FloorRules.dialerRoles("com.truecaller", "com.android.dialer", sys)
        assertTrue("com.android.dialer" in d); assertFalse("com.truecaller" in d)
        org.junit.Assert.assertEquals("com.truecaller", callOnly)
        val (d2, c2) = FloorRules.dialerRoles("com.android.dialer", "com.android.dialer", sys)
        assertTrue("com.android.dialer" in d2); org.junit.Assert.assertNull(c2)
    }
}

class TypedCodeTest {
    @Test fun typedCodes() {
        org.junit.Assert.assertEquals(Link.PairQr("https://demo.uptimo.parallaxindia.com", "K7Q2ABCD3456"),
            Link.parseTypedCode("k7q2-abcd 3456", ""))
        org.junit.Assert.assertEquals(Link.PairQr("https://x.example", "K7Q2ABCD3456"),
            Link.parseTypedCode("UPTIMO-PAIR:https://x.example:K7Q2ABCD3456", ""))
        org.junit.Assert.assertNull(Link.parseTypedCode("K7Q2ABCD345", ""))
        org.junit.Assert.assertNull(Link.parseTypedCode("K7Q2ABCD3450", "")) // 0 is not in the code alphabet
    }
}
