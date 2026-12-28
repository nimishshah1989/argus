package com.uptimo.floor

import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * The phone-area beacon. A phone (or later a small beacon) in the phone area sends a
 * Bluetooth advertisement carrying 8 bytes that change every 30 seconds:
 * the first 8 bytes of HMAC-SHA256(secret, "AREA:" + window). A worker can't make one
 * without the company secret, and a recording stops working after about a minute and a half.
 */
object BeaconCode {
    /** Our own service id, so the scan ignores every other Bluetooth device. */
    val SERVICE: UUID = UUID.fromString("6b1e0001-7c3a-4f0e-9d0b-75707469606d")

    fun payload(secret: String, window: Long): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return mac.doFinal("AREA:$window".toByteArray(Charsets.UTF_8)).copyOf(8)
    }

    fun payloadNow(secret: String, nowMs: Long) = payload(secret, BreakCode.windowAt(nowMs))

    /** True if [data] is a payload for now, two windows back or one ahead (clock drift). */
    fun valid(secret: String, data: ByteArray?, nowMs: Long): Boolean {
        if (data == null || data.size != 8) return false
        val now = BreakCode.windowAt(nowMs)
        var ok = false
        for (w in (now - BreakCode.GRACE_WINDOWS)..(now + 1)) {
            val p = payload(secret, w)
            var diff = 0
            for (i in 0 until 8) diff = diff or (p[i].toInt() xor data[i].toInt())
            if (diff == 0) ok = true
        }
        return ok
    }

    /** Apple's company id in Bluetooth adverts, and the two bytes that mark an iBeacon. */
    const val APPLE_ID = 0x004C

    /**
     * True if [mfr] (Apple manufacturer data) is an iBeacon with this [uuid]. iBeacons carry no
     * changing code, so anyone who reads the ID off the air can copy it: test use only.
     */
    fun isIBeacon(mfr: ByteArray?, uuid: UUID?): Boolean {
        if (mfr == null || uuid == null || mfr.size < 18) return false
        if (mfr[0] != 0x02.toByte() || mfr[1] != 0x15.toByte()) return false
        val bb = java.nio.ByteBuffer.wrap(mfr, 2, 16)
        return UUID(bb.long, bb.long) == uuid
    }

    fun ibeaconPrefix(uuid: UUID): ByteArray {
        val bb = java.nio.ByteBuffer.allocate(18)
        bb.put(0x02); bb.put(0x15); bb.putLong(uuid.mostSignificantBits); bb.putLong(uuid.leastSignificantBits)
        return bb.array()
    }

    fun parseUuid(text: String): UUID? = try { UUID.fromString(text.trim()) } catch (e: IllegalArgumentException) { null }
}
