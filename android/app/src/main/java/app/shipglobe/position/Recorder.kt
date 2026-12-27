package app.shipglobe.position

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.PendingIntent.FLAG_IMMUTABLE
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import app.shipglobe.MainActivity
import app.shipglobe.R
import app.shipglobe.alert.Alerts
import app.shipglobe.navigator

/** Keeps GPS going with the screen off: for one position every five minutes, and while its owner is ashore only to notice when that ends. */
class Recorder : Service() {
    private lateinit var chip: GpsChip
    private lateinit var awake: PowerManager.WakeLock
    private val main = Handler(Looper.getMainLooper())
    private val rest = Runnable { chip.start(pace) }
    private val beat = { update() }
    /** The times between two answers of this are the times without GPS. Null while ashore. */
    private var run: Long? = null
    private var startedAt = 0L
    private var saidAt = 0L
    private var hurrying = false
    /** The title and the text of the notice. */
    private var said = "" to ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        chip = GpsChip(this, navigator, ::heard)
        awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shipglobe:recorder").apply { setReferenceCounted(false) }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            remember(this, wanted = false)
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            ServiceCompat.startForeground(this, RUNNING, runningNotice(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } catch (_: RuntimeException) {
            // Android has started it again by itself, and then does not let it use GPS.
            RestartNotice.show(this)
            stopSelf()
            return START_NOT_STICKY
        }
        if (navigator.recordingSince != null) return START_STICKY
        navigator.recordingSince = SystemClock.elapsedRealtime()
        navigator.listen(beat)
        navigator.changed()
        return START_STICKY
    }

    override fun onDestroy() {
        chip.stop()
        main.removeCallbacksAndMessages(null)
        if (awake.isHeld) awake.release()
        if (navigator.recordingSince == null) return
        stillHere(always = true)
        navigator.forget(beat)
        navigator.recordingSince = null
        navigator.changed()
    }

    private val aboard get() = navigator.state.mode == Mode.ABOARD

    private val pace get() = if (navigator.eager) EAGER_MS else if (aboard) Track.EVERY_MS else ASHORE_MS

    /** Something may have changed: a position, the satellites, or where the owner is. */
    private fun update() {
        if (aboard != (run != null)) {
            stillHere(always = true)
            if (aboard) count() else run = null
        }
        if (words != said) getSystemService(NotificationManager::class.java).notify(RUNNING, runningNotice())
        if (!hurrying) chip.start(pace)
        stillHere()
    }

    private fun count() {
        startedAt = SystemClock.elapsedRealtime()
        saidAt = startedAt
        run = navigator.track.startRun(navigator.time.now())
    }

    /** The first answer after a rest often comes before the chip has said which satellites it used. Then it looks again at once. */
    private fun heard(trusted: Boolean) {
        if (trusted) {
            main.removeCallbacks(rest)
            hurrying = false
            rest.run()
            if (awake.isHeld) awake.release()
        } else if (!hurrying) {
            hurrying = true
            awake.acquire(HURRY_MS)
            chip.start(1_000)
            main.postDelayed({ hurrying = false; rest.run() }, HURRY_MS)
        }
    }

    /** Leaves a sign of life every minute, so that time when Android had stopped the recorder is not taken for time without GPS. */
    private fun stillHere(always: Boolean = false) {
        val run = run ?: return
        val elapsed = SystemClock.elapsedRealtime()
        if (!always && elapsed - saidAt < 60_000) return
        saidAt = elapsed
        val now = navigator.time.now()
        navigator.track.alive(run, first = now - (elapsed - startedAt), last = now)
    }

    private val words get() = when {
        !aboard -> "Recording is paused" to "It goes on when you're back on board"
        navigator.alarm != null -> "GPS looks fake" to "Recording goes on when it makes sense again"
        else -> "Recording the voyage" to "One position every 5 minutes"
    }

    private fun runningNotice() = words.also { said = it }.let { (title, text) -> notice(this, title, text) }
        .setOngoing(true)
        .addAction(0, "Stop", PendingIntent.getService(this, 1, Intent(this, Recorder::class.java).setAction(STOP), FLAG_IMMUTABLE))
        .build()

    companion object {
        private const val STOP = "stop"
        private const val RUNNING = 1
        private const val HURRY_MS = 30_000L
        private const val EAGER_MS = 20_000L
        private const val ASHORE_MS = 10 * 60_000L
        private const val CHANNEL = "recorder"
        private const val WANTED = "wanted"

        private fun memory(context: Context) = context.getSharedPreferences("recorder", Context.MODE_PRIVATE)

        /** The owner wants the voyage recorded, also after the device has started again. */
        fun wanted(context: Context) = memory(context).getBoolean(WANTED, false)

        fun remember(context: Context, wanted: Boolean) = memory(context).edit { putBoolean(WANTED, wanted) }

        /** Only while the app is on the screen: at other times Android refuses. False when GPS is not allowed. */
        fun start(context: Context): Boolean {
            if (context.navigator.gps in listOf("denied", "missing")) return false
            remember(context, wanted = true)
            RestartNotice.cancel(context)
            ContextCompat.startForegroundService(context, Intent(context, Recorder::class.java))
            return true
        }

        fun stop(context: Context) {
            remember(context, wanted = false)
            context.stopService(Intent(context, Recorder::class.java))
        }

        /** No sound, and nothing about the ship: anyone can see it on a locked screen. */
        fun notice(context: Context, title: String, text: String): NotificationCompat.Builder {
            context.getSystemService(NotificationManager::class.java)
                .createNotificationChannel(NotificationChannel(CHANNEL, "Voyage recorder", NotificationManager.IMPORTANCE_LOW))
            return NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.icon_small)
                .setContentTitle(title)
                .setContentText(text)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), FLAG_IMMUTABLE))
        }
    }
}

/** After a restart of the device or an update of the app, only its owner can start the recorder again. This tells them. Alerts are set again. */
class RestartNotice : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (Recorder.wanted(context)) show(context)
        Alerts.plan(context)
    }

    companion object {
        private const val STOPPED = 2

        fun show(context: Context) = context.getSystemService(NotificationManager::class.java)
            .notify(STOPPED, Recorder.notice(context, "Recording has stopped", "Tap here to go on recording the voyage").setAutoCancel(true).build())

        fun cancel(context: Context) = context.getSystemService(NotificationManager::class.java).cancel(STOPPED)
    }
}
