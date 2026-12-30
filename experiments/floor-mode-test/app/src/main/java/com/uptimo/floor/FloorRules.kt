package com.uptimo.floor

/** Pure rules, kept free of Android so they can be unit tested. */
object FloorRules {

    data class State(
        val shiftOn: Boolean,
        val shiftStartedAt: Long,
        val shiftHours: Int,
        val breakUntil: Long,
        /** Roster end time; 0 = [shiftHours] after the start. */
        val endsAt: Long = 0,
    )

    /**
     * OFF: no shift, nothing covered. BLOCKING: inside the floor, only allowed apps open.
     * PHONE_AREA: the phone-area beacon was heard in the last [graceMs], so everything opens.
     * ON_BREAK: the canteen QR was scanned (fallback if the beacon is down).
     */
    enum class Mode { OFF, BLOCKING, PHONE_AREA, ON_BREAK, SHIFT_ENDED }

    fun mode(s: State, now: Long, lastBeaconAt: Long = 0, graceMs: Long = 30_000): Mode = when {
        !s.shiftOn -> Mode.OFF
        now >= (if (s.endsAt > s.shiftStartedAt) s.endsAt else s.shiftStartedAt + s.shiftHours * 3_600_000L) -> Mode.SHIFT_ENDED
        lastBeaconAt > 0 && now - lastBeaconAt in 0 until graceMs -> Mode.PHONE_AREA
        now < s.breakUntil -> Mode.ON_BREAK
        else -> Mode.BLOCKING
    }

    /**
     * Floor rule (Nimish, 25 Dec): on the floor only phone calls, SMS and Uptimo open.
     * Everything else is covered, WhatsApp, browsers, Settings and payment apps included.
     * These are the call, SMS and alarm apps of common Indian phone brands. The phone's own
     * home screens, keyboards, dialers and SMS app are added on the phone (see UsageWatchService).
     */
    val defaultAllow: List<String> = listOf(
        // calls, incoming-call screens and emergency calls
        "com.google.android.dialer", "com.android.dialer", "com.samsung.android.dialer",
        "com.android.incallui", "com.samsung.android.incallui", "com.android.phone",
        "com.android.server.telecom", "com.android.emergency", "com.google.android.contacts",
        "com.samsung.android.app.contacts", "com.android.contacts",
        // alarms ringing
        "com.google.android.deskclock", "com.sec.android.app.clockpackage", "com.android.deskclock",
        // Android's own permission and app-chooser dialogs (Uptimo asks for the microphone)
        "com.google.android.permissioncontroller", "com.android.permissioncontroller",
        "com.android.intentresolver", "android",
    )

    /**
     * SMS apps of common brands. Allowed only while the company's "SMS allowed" switch is on;
     * the phone's own default SMS app is added on the phone. Kept out of [defaultAllow] so the
     * switch really closes them (it didn't in 0.3, found on the emulator 28 Dec).
     */
    val smsApps: Set<String> = setOf(
        "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms",
        "com.android.messaging",
    )

    /** Calling and in-call apps of common brands; the phone's own default dialer is added on the phone. */
    val knownDialers: Set<String> = setOf(
        "com.google.android.dialer", "com.android.dialer", "com.samsung.android.dialer",
        "com.android.incallui", "com.samsung.android.incallui", "com.android.phone", "com.android.server.telecom",
    )

    /**
     * Which apps to trust for a job (SMS, calls, home screen, keyboard): the [known] list, the phone's
     * chosen [defaults], and of the apps that merely say they can do the job ([handlers]) only the
     * phone maker's own. Never "any app that says it can": WhatsApp says it can send SMS (29 Dec).
     */
    fun trustedApps(
        known: Set<String>, defaults: List<String>, handlers: List<String>,
        isSystem: (String) -> Boolean, systemHandlersToo: Boolean = true,
    ): Set<String> = known + defaults + (if (systemHandlersToo) handlers.filter(isSystem) else emptyList()) - neverTrust

    /** Chat, social and video apps: never trusted as a phone app, even if preinstalled by the maker or set as a default. */
    val neverTrust: Set<String> = setOf(
        "com.whatsapp", "com.whatsapp.w4b", "com.facebook.katana", "com.facebook.lite", "com.facebook.orca",
        "com.facebook.mlite", "com.instagram.android", "com.instagram.lite", "org.telegram.messenger",
        "org.thunderdog.challegram", "com.snapchat.android", "com.google.android.youtube", "com.zhiliaoapp.musically",
        "com.sharechat.app", "in.mohalla.sharechat", "in.mohalla.video", "com.eterno.shortvideos", "com.josh.app",
        "com.twitter.android", "com.linkedin.android", "com.google.android.apps.youtube.music", "com.jio.jiochat",
        "org.thoughtcrime.securesms", "jp.naver.line.android", "com.viber.voip", "com.imo.android.imoim",
        "com.android.chrome", "com.UCMobile.intl", "com.opera.browser", "com.opera.mini.native",
    )

    /**
     * Calling apps. The phone maker's own dialer is always open. A Play Store dialer chosen as the
     * phone's calling app (Truecaller is common in India) opens only while a call rings or is on,
     * so calls still work but its feeds and payments stay covered; outgoing calls use the phone's
     * own Phone app. Returns (always open, open only during a call).
     */
    fun dialerRoles(defaultDialer: String?, systemDialer: String?, isSystem: (String) -> Boolean): Pair<Set<String>, String?> {
        val always = knownDialers + listOfNotNull(systemDialer, defaultDialer).filter { isSystem(it) } - neverTrust
        val callOnly = defaultDialer?.takeIf { it !in always && it !in neverTrust }
        return always to callOnly
    }

    /** Allowed apps now: the company list, with SMS apps added or taken away by the SMS switch. */
    fun allowedNow(companyList: Set<String>, smsOn: Boolean, smsHere: Set<String>): Set<String> =
        if (smsOn) companyList + smsHere else companyList - smsHere

    /** Never covered whatever a list says: the status bar, notification shade and Quick Settings. */
    val neverCover: Set<String> = setOf("com.android.systemui")

    /** Kept for the docs and the bank check: payment apps work only on a break, in the phone area. */
    val paymentApps: List<Pair<String, String>> = listOf(
        "Google Pay" to "com.google.android.apps.nbu.paisa.user",
        "PhonePe" to "com.phonepe.app",
        "Paytm" to "net.one97.paytm",
        "BHIM" to "in.org.npci.upiapp",
        "YONO SBI" to "com.sbi.lotusintouch",
        "ICICI iMobile" to "com.csam.icici.bank.imobile",
        "HDFC Bank" to "com.snapwork.hdfc",
        "Axis Mobile" to "com.axis.mobile",
        "Kotak" to "com.msf.kbank.mobile",
        "Bank of Baroda" to "com.bankofbaroda.mconnect",
    )

    /** How long the camera or file picker stays open after Uptimo itself opens it. */
    const val PICKER_PASS_MS = 3 * 60_000L

    /** How long the emergency unlock lasts. It needs no code and the supervisor sees it. */
    const val EMERGENCY_MINUTES = 10

    /**
     * Whether to cover the screen. [visible] is every app on screen now: in split screen,
     * floating windows or picture-in-picture there can be two or more. If any one of them is
     * not allowed, the whole screen is covered.
     */
    fun shouldCover(
        visible: Set<String>, self: String, allow: Set<String>, phoneAllowed: Set<String>,
        pickerApps: Set<String>, pickerPassUntil: Long, now: Long,
    ): Boolean = visible.any { pkg ->
        !(pkg == self || pkg in neverCover || pkg in allow || pkg in phoneAllowed ||
            (now < pickerPassUntil && pkg in pickerApps))
    }

    /**
     * Screens on display after a batch of usage events, oldest first. Keys are one screen each
     * ("package/class"), not one app: when an app moves from its splash screen to its main
     * screen, Android reports "main resumed, splash stopped", and tracking by app would wrongly
     * drop the app (found on the emulator, 28 Dec). A paused screen (split screen,
     * picture-in-picture) still counts as visible.
     */
    fun visibleAfter(start: Set<String>, events: List<Pair<String, Ev>>): Set<String> {
        val v = start.toMutableSet()
        for ((pkg, ev) in events) when (ev) {
            Ev.RESUMED -> v.add(pkg)
            Ev.STOPPED -> v.remove(pkg)
            Ev.PAUSED -> {}
        }
        return v
    }

    enum class Ev { RESUMED, STOPPED, PAUSED }

    /**
     * Screens of this phone user that are resumed (in front, taking touches) after [events].
     * When this is empty for a moment while the phone is unlocked, the screen in front belongs to
     * another app space (a clone or work profile), whose apps Android hides from us (29 Dec).
     */
    fun resumedAfter(start: Set<String>, events: List<Pair<String, Ev>>): Set<String> {
        val r = start.toMutableSet()
        for ((k, ev) in events) if (ev == Ev.RESUMED) r.add(k) else r.remove(k)
        return r
    }

    /** Cover for a second app space: only if one exists, nothing of ours resumed for [graceMs], unlocked. */
    fun coverForOtherSpace(spaces: Int, resumedEmptySince: Long, now: Long, locked: Boolean, graceMs: Long = 1500): Boolean =
        spaces > 1 && !locked && resumedEmptySince > 0 && now - resumedEmptySince >= graceMs

    /**
     * Packages to judge: every screen still visible plus the screen resumed last. When an app
     * opens a second copy of the same screen, Android reports "new copy resumed, old copy
     * stopped" with the same name, which empties the set although the app is still in front
     * (found on the emulator, 28 Dec: Calendar and Chrome escaped the cover this way).
     */
    fun onScreen(visible: Set<String>, lastResumed: String?): Set<String> =
        packagesOf(if (lastResumed != null) visible + lastResumed else visible)

    /** The screen resumed last in a batch of events, or [previous] if none was. */
    fun lastResumed(previous: String?, events: List<Pair<String, Ev>>): String? =
        events.lastOrNull { it.second == Ev.RESUMED }?.first ?: previous

    /**
     * Whether to cover an allowed app because the camera is in use behind it (photo of a
     * drawing sent by SMS). Only for SMS apps and company-approved apps: the dialer keeps
     * video calls, and Uptimo's own scanner or an Uptimo photo pass is not a leak.
     */
    fun coverForCamera(
        cameraBusy: Boolean, locked: Boolean, onScreen: Set<String>, self: String,
        watched: Set<String>, uptimoCameraPass: Boolean,
    ): Boolean = cameraBusy && !locked && !uptimoCameraPass && onScreen.any { it != self && it in watched }

    /**
     * How long Floor Mode was not running, from the last heartbeat it wrote, if longer than
     * [minGapMs]. Catches the pull-down "Stop" and other kills, which Android doesn't announce.
     */
    fun offGapMs(lastAlive: Long, now: Long, minGapMs: Long = 15_000): Long? =
        if (lastAlive > 0 && now - lastAlive > minGapMs) now - lastAlive else null

    fun screenKey(pkg: String, cls: String?) = "$pkg/${cls ?: ""}"
    fun packagesOf(screens: Set<String>): Set<String> = screens.map { it.substringBefore('/') }.toSet()

    /**
     * Home screens that may stay uncovered. Android also lists Settings as a fallback home
     * screen, which would leave Settings (force stop, permissions) open on the floor.
     */
    fun realLaunchers(homeHandlers: List<String>, settingsApps: Set<String>): Set<String> =
        homeHandlers.filter { it !in settingsApps && it != "com.android.settings" }.toSet()

    /**
     * Whether the roster may start the shift now. Not if the worker already ended a shift inside
     * this roster window: a restart or app update after "Leave without a code" restarted blocking
     * at home (emulator, 30 Dec).
     */
    fun rosterMayStart(rosterStart: Long, rosterEnd: Long, now: Long, shiftEndedAt: Long): Boolean =
        rosterStart in 1..now && now < rosterEnd && shiftEndedAt < rosterStart

    enum class CodeAction { START_SHIFT, START_BREAK, END_BREAK, CHECK_OUT, ALREADY_ON, NO_SHIFT }

    /** What a valid scanned code does, given whether a shift is running. */
    fun onCode(kind: BreakCode.Kind, shiftRunning: Boolean, onBreak: Boolean = false): CodeAction = when (kind) {
        // The entry code on the way back from a break ends the break at once (first real-phone
        // test, 28 Dec: it only said "already running" and the break carried on).
        BreakCode.Kind.ENTRY -> when {
            !shiftRunning -> CodeAction.START_SHIFT
            onBreak -> CodeAction.END_BREAK
            else -> CodeAction.ALREADY_ON
        }
        BreakCode.Kind.BREAK -> if (shiftRunning) CodeAction.START_BREAK else CodeAction.NO_SHIFT
        BreakCode.Kind.EXIT -> if (shiftRunning) CodeAction.CHECK_OUT else CodeAction.NO_SHIFT
    }

    /**
     * During a shift the worker can't change the allowed list or other settings, or they could
     * simply add WhatsApp. Settings open again after checking out.
     */
    fun settingsLocked(mode: Mode): Boolean = mode == Mode.BLOCKING || mode == Mode.ON_BREAK || mode == Mode.PHONE_AREA

    /** Hosts the locked web window may open: Uptimo plus any the company approved. */
    fun approvedHosts(uptimoHost: String?, extra: String): Set<String> =
        (listOfNotNull(uptimoHost) + parsePackages(extra).map { it.removePrefix("https://").substringBefore('/').lowercase() }).toSet()

    fun webAllowed(scheme: String?, host: String?, hosts: Set<String>) =
        scheme == "https" && host != null && host.lowercase() in hosts

    fun parsePackages(text: String): List<String> =
        text.split(',', '\n', ' ').map { it.trim() }.filter { it.isNotEmpty() }.distinct()
}
