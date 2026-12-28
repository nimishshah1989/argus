package com.uptimo.floor

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * The canteen code. A screen in the canteen shows a QR code that changes every 30 seconds.
 * Its text is "UPTIMO-BREAK:<window>:<tag>", where window = seconds since 1970 / 30 and
 * tag = the first 8 bytes, in hex, of HMAC-SHA256(secret, window as text).
 * A photo of the code stops working after about a minute and a half.
 */
object BreakCode {
    const val WINDOW_SECONDS = 30L
    /** How many earlier windows still count, to allow for a slow scan or clock drift. */
    const val GRACE_WINDOWS = 2L
    private const val PREFIX = "UPTIMO-BREAK"

    /** Entry (gate, shift start), break (phone area) and exit (gate, shift end) codes differ. */
    enum class Kind { ENTRY, BREAK, EXIT }

    private fun message(kind: Kind, window: Long) = if (kind == Kind.BREAK) window.toString() else "${kind.name}:$window"

    fun tag(secret: String, kind: Kind, window: Long): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal(message(kind, window).toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }

    fun codeFor(secret: String, kind: Kind, window: Long): String = "UPTIMO-${kind.name}:$window:${tag(secret, kind, window)}"

    /** Which kind of code this is (if it is one of ours and valid now), and whether it is fresh. */
    fun read(secret: String, scanned: String, nowMs: Long): Pair<Kind?, Result> {
        val parts = scanned.trim().split(":")
        if (parts.size != 3 || !parts[0].startsWith("UPTIMO-")) return null to Result.WRONG
        val kind = Kind.values().firstOrNull { "UPTIMO-${it.name}" == parts[0] } ?: return null to Result.WRONG
        val window = parts[1].toLongOrNull() ?: return null to Result.WRONG
        if (!constantTimeEquals(tag(secret, kind, window), parts[2].lowercase())) return null to Result.WRONG
        val now = windowAt(nowMs)
        return kind to (if (window in (now - GRACE_WINDOWS)..(now + 1)) Result.OK else Result.EXPIRED)
    }

    fun windowAt(nowMs: Long): Long = nowMs / 1000 / WINDOW_SECONDS

    fun tag(secret: String, window: Long): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val digest = mac.doFinal(window.toString().toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }

    fun codeFor(secret: String, window: Long): String = "$PREFIX:$window:${tag(secret, window)}"

    enum class Result { OK, EXPIRED, WRONG }

    fun check(secret: String, scanned: String, nowMs: Long): Result {
        val parts = scanned.trim().split(":")
        if (parts.size != 3 || parts[0] != PREFIX) return Result.WRONG
        val window = parts[1].toLongOrNull() ?: return Result.WRONG
        if (!constantTimeEquals(tag(secret, window), parts[2].lowercase())) return Result.WRONG
        val now = windowAt(nowMs)
        // One window ahead is allowed for a canteen screen whose clock runs a little fast.
        return if (window in (now - GRACE_WINDOWS)..(now + 1)) Result.OK else Result.EXPIRED
    }

    private fun constantTimeEquals(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var diff = 0
        for (i in a.indices) diff = diff or (a[i].code xor b[i].code)
        return diff == 0
    }
}
