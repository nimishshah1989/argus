package com.uptimo.floor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BeaconCodeTest {
    private val secret = "test-secret"
    private val now = 1_798_000_000_000L

    @Test fun currentCodeAccepted() = assertTrue(BeaconCode.valid(secret, BeaconCode.payloadNow(secret, now), now))
    @Test fun eightBytes() = assertEquals(8, BeaconCode.payloadNow(secret, now).size)
    @Test fun recordingStopsWorkingAfterAboutAMinuteAndAHalf() {
        val old = BeaconCode.payloadNow(secret, now)
        assertTrue(BeaconCode.valid(secret, old, now + 60_000))
        assertFalse(BeaconCode.valid(secret, old, now + 100_000))
    }
    @Test fun otherCompanySecretRefused() = assertFalse(BeaconCode.valid("other", BeaconCode.payloadNow(secret, now), now))
    @Test fun junkRefused() {
        assertFalse(BeaconCode.valid(secret, null, now))
        assertFalse(BeaconCode.valid(secret, ByteArray(8), now))
        assertFalse(BeaconCode.valid(secret, ByteArray(3), now))
    }
    @Test fun differsFromCanteenCode() =
        assertFalse(BeaconCode.payloadNow(secret, now).joinToString("") { "%02x".format(it) } ==
            BreakCode.tag(secret, BreakCode.windowAt(now)))

    @Test fun ibeaconMatchesOnlyItsUuid() {
        val u = java.util.UUID.fromString("39ED98FF-2900-441A-802F-9C398FC199D2")
        val mfr = BeaconCode.ibeaconPrefix(u) + byteArrayOf(0, 100, 0, 1, -59) // major 100, minor 1, power
        assertTrue(BeaconCode.isIBeacon(mfr, u))
        assertFalse(BeaconCode.isIBeacon(mfr, java.util.UUID.randomUUID()))
        assertFalse(BeaconCode.isIBeacon(mfr, null))
        assertFalse(BeaconCode.isIBeacon(byteArrayOf(0x02, 0x15), u))
        assertEquals(u, BeaconCode.parseUuid(" 39ed98ff-2900-441a-802f-9c398fc199d2 "))
        assertEquals(null, BeaconCode.parseUuid("not a uuid"))
    }
}
