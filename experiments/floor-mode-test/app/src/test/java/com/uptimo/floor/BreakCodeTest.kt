package com.uptimo.floor

import org.junit.Assert.assertEquals
import org.junit.Test

class BreakCodeTest {
    private val secret = Prefs.DEFAULT_SECRET
    private val now = 1_798_000_000_000L // a fixed moment
    private val window = BreakCode.windowAt(now)

    @Test fun currentCodeWorks() =
        assertEquals(BreakCode.Result.OK, BreakCode.check(secret, BreakCode.codeFor(secret, window), now))

    @Test fun codeFromOneMinuteAgoStillWorks() =
        assertEquals(BreakCode.Result.OK, BreakCode.check(secret, BreakCode.codeFor(secret, window - 2), now))

    @Test fun photoFromTwoMinutesAgoIsRefused() =
        assertEquals(BreakCode.Result.EXPIRED, BreakCode.check(secret, BreakCode.codeFor(secret, window - 4), now))

    @Test fun otherSecretIsRefused() =
        assertEquals(BreakCode.Result.WRONG, BreakCode.check(secret, BreakCode.codeFor("other", window), now))

    @Test fun editedWindowIsRefused() {
        val tag = BreakCode.tag(secret, window - 10)
        assertEquals(BreakCode.Result.WRONG, BreakCode.check(secret, "UPTIMO-BREAK:$window:$tag", now))
    }

    @Test fun junkIsRefused() {
        assertEquals(BreakCode.Result.WRONG, BreakCode.check(secret, "hello", now))
        assertEquals(BreakCode.Result.WRONG, BreakCode.check(secret, "UPTIMO-BREAK:x:y", now))
    }

    /** Same value the canteen page computes; the same value canteen/logic.js and Python hmac give. */
    @Test fun matchesCanteenPage() =
        assertEquals("UPTIMO-BREAK:59933333:f88c5e0b3bd2ae91", BreakCode.codeFor(secret, 59933333))

    @Test fun kindsAreReadAndCantBeSwapped() {
        val secret = "k"; val now = 1_798_000_000_000L; val w = BreakCode.windowAt(now)
        for (k in BreakCode.Kind.values()) {
            val (kind, r) = BreakCode.read(secret, BreakCode.codeFor(secret, k, w), now)
            org.junit.Assert.assertEquals(k, kind); org.junit.Assert.assertEquals(BreakCode.Result.OK, r)
        }
        // A break code relabelled as an exit code is refused.
        val forged = BreakCode.codeFor(secret, BreakCode.Kind.BREAK, w).replace("UPTIMO-BREAK", "UPTIMO-EXIT")
        org.junit.Assert.assertEquals(BreakCode.Result.WRONG, BreakCode.read(secret, forged, now).second)
        org.junit.Assert.assertEquals(BreakCode.Result.EXPIRED, BreakCode.read(secret, BreakCode.codeFor(secret, BreakCode.Kind.EXIT, w - 5), now).second)
    }
    @Test fun sameAsTheCodeScreen() {
        // From canteen/logic.js gateCode('k','EXIT',5) and breakCode(test secret, 59933333)
        org.junit.Assert.assertEquals("UPTIMO-EXIT:5:10385a77381569c1", BreakCode.codeFor("k", BreakCode.Kind.EXIT, 5))
        org.junit.Assert.assertEquals("UPTIMO-BREAK:59933333:f88c5e0b3bd2ae91",
            BreakCode.codeFor("uptimo-floor-test-secret-change-me", BreakCode.Kind.BREAK, 59933333))
    }
}
