package com.uptimo.floor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinkTest {
    @Test fun readsPairCodeSplittingOnLastColon() {
        val q = Link.parsePairQr("UPTIMO-PAIR:https://demo.uptimo.parallaxindia.com:K7Q2ABCD2345")!!
        assertEquals("https://demo.uptimo.parallaxindia.com", q.baseUrl)
        assertEquals("K7Q2ABCD2345", q.code)
    }
    @Test fun readsPairCodeWithPort() =
        assertEquals("https://h.example:8443", Link.parsePairQr("UPTIMO-PAIR:https://h.example:8443:K7Q2ABCD2345")!!.baseUrl)
    @Test fun refusesHttpAndBadCodes() {
        assertNull(Link.parsePairQr("UPTIMO-PAIR:http://h.example:K7Q2ABCD2345"))
        assertNull(Link.parsePairQr("UPTIMO-PAIR:https://h.example:k7q2"))
        assertNull(Link.parsePairQr("UPTIMO-BREAK:1:abc"))
    }
    @Test fun rosterShiftEndsAtRosterEnd() {
        val st = FloorRules.State(shiftOn = true, shiftStartedAt = 1_000, shiftHours = 0, breakUntil = 0, endsAt = 10_000)
        assertEquals(FloorRules.Mode.BLOCKING, FloorRules.mode(st, 9_999))
        assertEquals(FloorRules.Mode.SHIFT_ENDED, FloorRules.mode(st, 10_000))
    }
}

class MediaKindTest {
    @Test fun names() {
        assertEquals("screenshot", FloorRules.mediaKind("Pictures/Screenshots/", false))
        assertEquals("screenshot", FloorRules.mediaKind("DCIM/Screenshots/", false))
        assertEquals("photo", FloorRules.mediaKind("DCIM/Camera/", false))
        assertEquals("screen recording", FloorRules.mediaKind("Movies/ScreenRecordings/", true))
        assertEquals("video", FloorRules.mediaKind("DCIM/Camera/", true))
        assertEquals("picture", FloorRules.mediaKind("Pictures/WhatsApp/", false))
    }
}
