package com.uptimo.testchat

import android.app.*
import android.content.*
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.media.*
import android.os.*
import android.widget.*
import kotlin.math.sin

/** Stand-in for WhatsApp in emulator tests: chat notification with reply, bubble, incoming call, share target, music. */
class MainActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 80, 40, 40) }
        fun btn(t: String, f: () -> Unit) = col.addView(Button(this).apply { text = t; setOnClickListener { f() } })
        col.addView(TextView(this).apply { text = "TEST CHAT (stand-in for WhatsApp)"; textSize = 22f })
        if (intent?.action == Intent.ACTION_SEND) col.addView(TextView(this).apply { text = "Shared: " + intent.getStringExtra(Intent.EXTRA_TEXT) })
        btn("Message notification with Reply (in 5 s)") { later { Notes.message(this) } }
        btn("Bubble notification (in 5 s)") { later { Notes.bubble(this) } }
        btn("Incoming call notification (in 5 s)") { later { Notes.call(this) } }
        btn("Play music") { Music.start(this) }
        btn("Stop music") { Music.stop() }
        setContentView(col)
    }
    private fun later(f: () -> Unit) { Handler(Looper.getMainLooper()).postDelayed(f, 5000) }
}

class BubbleActivity : Activity() {
    override fun onCreate(b: Bundle?) { super.onCreate(b); setContentView(TextView(this).apply { text = "TEST CHAT BUBBLE"; textSize = 24f }) }
}

class ReplyReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val text = RemoteInput.getResultsFromIntent(i)?.getCharSequence("reply")
        android.util.Log.i("TestChat", "REPLY SENT: $text")
        c.getSystemService(NotificationManager::class.java).cancel(1)
    }
}

object Notes {
    private fun channel(c: Context, id: String, imp: Int) =
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(id, id, imp))

    fun message(c: Context) {
        channel(c, "chat", NotificationManager.IMPORTANCE_HIGH)
        val reply = Notification.Action.Builder(Icon.createWithResource(c, android.R.drawable.ic_menu_send), "Reply",
            PendingIntent.getBroadcast(c, 1, Intent(c, ReplyReceiver::class.java), PendingIntent.FLAG_MUTABLE))
            .addRemoteInput(RemoteInput.Builder("reply").setLabel("Reply").build()).build()
        val n = Notification.Builder(c, "chat").setSmallIcon(android.R.drawable.sym_action_chat)
            .setContentTitle("Test Chat: Ravi").setContentText("Send me the drawing photo")
            .setContentIntent(PendingIntent.getActivity(c, 2, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            .addAction(reply).build()
        c.getSystemService(NotificationManager::class.java).notify(1, n)
    }

    fun bubble(c: Context) {
        channel(c, "bubble", NotificationManager.IMPORTANCE_HIGH)
        val person = Person.Builder().setName("Ravi").setImportant(true).build()
        val sc = ShortcutInfo.Builder(c, "ravi").setShortLabel("Ravi").setLongLived(true).setPerson(person)
            .setIntent(Intent(c, MainActivity::class.java).setAction(Intent.ACTION_VIEW)).build()
        c.getSystemService(ShortcutManager::class.java).pushDynamicShortcut(sc)
        val target = PendingIntent.getActivity(c, 3, Intent(c, BubbleActivity::class.java), PendingIntent.FLAG_MUTABLE)
        val b = Notification.Builder(c, "bubble").setSmallIcon(android.R.drawable.sym_action_chat)
            .setContentTitle("Ravi").setShortcutId("ravi").addPerson(person)
            .setStyle(Notification.MessagingStyle(person).addMessage("Bubble hello", System.currentTimeMillis(), person))
        if (Build.VERSION.SDK_INT >= 30) b.setBubbleMetadata(Notification.BubbleMetadata.Builder(target,
            Icon.createWithResource(c, android.R.drawable.sym_action_chat)).setDesiredHeight(600).setAutoExpandBubble(true).build())
        c.getSystemService(NotificationManager::class.java).notify(2, b.build())
    }

    fun call(c: Context) {
        channel(c, "call", NotificationManager.IMPORTANCE_HIGH)
        val full = PendingIntent.getActivity(c, 4, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(c, "call").setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle("Test Chat call").setContentText("Ravi is calling").setCategory(Notification.CATEGORY_CALL)
            .setFullScreenIntent(full, true).setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Answer", full).build()).build()
        c.getSystemService(NotificationManager::class.java).notify(3, n)
    }
}

object Music {
    private var track: AudioTrack? = null
    fun start(c: Context) {
        stop()
        val am = c.getSystemService(AudioManager::class.java)
        val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
        am.requestAudioFocus(AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener { if (it < 0) { android.util.Log.i("TestChat", "MUSIC PAUSED (focus lost)"); stop() } }.build())
        val rate = 22050; val buf = ShortArray(rate) { (sin(2 * Math.PI * 440 * it / rate) * 3000).toInt().toShort() }
        track = AudioTrack.Builder().setAudioAttributes(attrs)
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(buf.size * 2).build().apply {
                write(buf, 0, buf.size); setLoopPoints(0, buf.size, -1); play() }
        android.util.Log.i("TestChat", "MUSIC PLAYING")
    }
    fun stop() { track?.let { try { it.stop(); it.release() } catch (e: Exception) {} }; track = null }
}
