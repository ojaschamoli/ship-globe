package app.shipglobe.position

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.content.Context
import android.content.pm.PackageManager.FEATURE_LOCATION_GPS
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.edit
import org.json.JSONObject
import java.time.DateTimeException
import java.util.concurrent.CopyOnWriteArrayList

/** Keeps where the ship and its owner are. There is one for the whole app: the open page and the recorder both feed it. */
class Navigator(private val context: Context, private val water: Water = Water.open(context)) {
    val time = TrueTime(SystemClock::elapsedRealtime, System::currentTimeMillis, ::internetTime)
    val track = Track(context)

    private val memory = context.getSharedPreferences("ship", Context.MODE_PRIVATE)
    private var log = ShipLog(water, memory.getString(LOG, null)?.let(::JSONObject), track.last(), ::give)
    private val doubt = Doubt(memory.getString(DOUBT, null)?.let(::JSONObject))

    val state get() = log.state

    /** GPS looks fake. Until it makes sense again, the ship is where it was last for sure. */
    val alarm get() = doubt.alarm

    /** The last position of the ship. */
    val ship get() = state.ship

    /** The recorder should look more often for a while. */
    val eager get() = log.eager(time.now())

    /** Where the bow pointed when the ship last moved. */
    var heading: Float? = track.heading(state.joined)
        private set

    /** The time of the newest saved position of the ship. */
    var savedTime: Long? = track.last(state.joined)?.time
        private set

    /** The recorder has been running since then, in ms since the device started. Null when it is off. */
    var recordingSince: Long? = null

    /** Satellites in sight and in use. */
    var satellites = 0 to 0
        private set

    /** How long the chip took to find its first position, in ms. */
    var firstFixMs: Int? = null

    private val filter = FixFilter()
    private val motion = Motion()
    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private var foundAt = Long.MIN_VALUE
    private var savedAt = Long.MIN_VALUE
    private var rememberedAt = Long.MIN_VALUE
    /** Saved positions have gone to the ship or to its owner. */
    private var moved = false

    /** What the owner should know about GPS: ok, searching, off, denied or missing. */
    val gps: String
        get() {
            val manager = context.getSystemService(LocationManager::class.java)
            return when {
                !context.packageManager.hasSystemFeature(FEATURE_LOCATION_GPS) || LocationManager.GPS_PROVIDER !in manager.allProviders -> "missing"
                context.checkSelfPermission(ACCESS_FINE_LOCATION) != PERMISSION_GRANTED -> "denied"
                !manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> "off"
                foundAt != Long.MIN_VALUE && SystemClock.elapsedRealtime() - foundAt < FRESH_MS -> "ok"
                else -> "searching"
            }
        }

    fun listen(listener: () -> Unit) = listeners.add(listener)

    fun forget(listener: () -> Unit) = listeners.remove(listener)

    /** Something changed that the page may want to show. */
    fun changed() = listeners.forEach { it() }

    fun sky(seen: Int, used: Int) {
        satellites = seen to used
        filter.satellites(used, SystemClock.elapsedRealtime())
        look()
        changed()
    }

    /** Time passes also without GPS. */
    fun look() = decide { log.look(time.now()) }

    /** Takes a position from the chip. False when the chip should answer again at once, because this one proves nothing. */
    fun located(location: Location): Boolean {
        val elapsed = location.elapsedRealtimeNanos / 1_000_000
        val fix = Fix(
            time = location.time,
            lat = location.latitude,
            lon = location.longitude,
            accuracy = if (location.hasAccuracy()) location.accuracy else Float.MAX_VALUE,
            speed = if (location.hasSpeed()) location.speed else null,
            course = if (location.hasBearing()) location.bearing else null,
            source = Source.GPS,
        )
        if (!filter.accepts(fix, elapsed)) return false
        val before = alarm
        if (state.mode != Mode.ABOARD) doubt.take(fix, elapsed)
        else when (doubt.judge(fix, elapsed, time.now(), internetTime(), log.apart, log.onLand(fix))) {
            Verdict.GOOD -> {}
            Verdict.WAIT -> return false
            Verdict.FAKE -> {
                foundAt = elapsed
                if (before == null) remember()
                changed()
                return true
            }
        }
        time.gps(location.time, elapsed)
        foundAt = elapsed
        val here = motion.smooth(fix, elapsed).steady()
        decide(here) { log.add(here, recordingSince?.let { time.now() - (SystemClock.elapsedRealtime() - it) }) }
        ship?.course?.let { heading = it }
        if (savedAt == Long.MIN_VALUE || elapsed - savedAt >= Track.EVERY_MS - EARLY_MS) save(here, elapsed)
        if (before != null || rememberedAt == Long.MIN_VALUE || elapsed - rememberedAt >= REMEMBER_MS) remember()
        changed()
        return true
    }

    /** The owner says that GPS is right. */
    fun trust() {
        doubt.trust()
        log.trust()
        remember()
        changed()
    }

    fun typed(fix: Fix) {
        // Typing again soon corrects a slip.
        ship?.let { if (it.source == Source.TYPED && fix.time - it.time < SLIP_MS) track.remove(it.time) }
        decide { log.typed(fix) }
        fix.course?.let { heading = it }
        track.add(fix, Who.SHIP)
        savedTime = fix.time
        savedAt = SystemClock.elapsedRealtime()
        remember()
        changed()
    }

    /** The owner says where they are. */
    fun choose(mode: Mode) {
        decide { log.choose(mode, time.now()) }
        changed()
    }

    /** The owner says that the ship is still where it was. */
    fun notSailed() {
        decide { log.notSailed() }
        changed()
    }

    fun dismiss() {
        decide { log.dismiss() }
        changed()
    }

    /** The positions of this ship from a time on, oldest first. With an end, those of the ships before it as well. */
    fun rows(since: Long, until: Long? = null): List<Fix> = if (until == null) track.since(maxOf(since, state.joined)) else track.since(since, until)

    /** What another device needs, beside the track, to go on from here. */
    fun forBackup(): JSONObject = log.forBackup()

    /** Whether it can go on from there. */
    fun knows(from: JSONObject): Boolean = runCatching { ShipLog(water, from, null) { _, _ -> } }.isSuccess

    /** Another device's knowledge takes the place of this one's. Its track waits beside the other one. */
    fun restore(from: JSONObject) {
        track.exchange()
        log = ShipLog(water, from, null, ::give)
        doubt.forget()
        moved = false
        savedTime = track.last(state.joined)?.time
        heading = track.heading(state.joined)
        savedAt = Long.MIN_VALUE
        remember()
        LogNotice.show(context, state.open)
        changed()
    }

    /** The app leaves the screen: from here the estimate goes on the next time. */
    fun rest() {
        val at = state.me ?: ship ?: return
        save(at, savedAt)
        remember()
    }

    /** Lets the log decide something, saves what has come of it, and tells the owner. */
    private fun decide(here: Fix? = null, action: () -> Unit) {
        val before = state
        action()
        // Ashore there is no doubt, and back on board the ship can be anywhere.
        if (state.mode != before.mode) doubt.forget()
        if (moved || state.joined != before.joined) {
            moved = false
            savedTime = track.last(state.joined)?.time
            heading = track.heading(state.joined)
        }
        if (state.mode == before.mode && state.open == before.open) return
        if (here != null) save(here, SystemClock.elapsedRealtime())
        remember()
        LogNotice.show(context, state.open)
    }

    /** The log hands every saved position from a time on to the ship or to its owner. */
    private fun give(from: Long, who: Who) {
        track.reassign(from, who)
        moved = true
    }

    private fun save(here: Fix, elapsed: Long) {
        savedAt = elapsed
        val apart = state.me != null
        // The ship lies where it lies, also when its owner walks along the quay.
        val fix = if (apart) here else ship?.takeIf { it.time == here.time } ?: here
        track.add(fix, if (apart) Who.ME else Who.SHIP)
        if (apart) track.forgetOwner(before = here.time - DAY) else savedTime = fix.time
    }

    private fun remember() {
        rememberedAt = SystemClock.elapsedRealtime()
        memory.edit {
            putString(LOG, log.save().toString())
            putString(DOUBT, doubt.save().toString())
        }
    }

    /** Android asks a time server now and then, also when the owner sets the clock by hand. */
    private fun internetTime(): Long? = if (Build.VERSION.SDK_INT < 33) null else try {
        SystemClock.currentNetworkTimeClock().millis()
    } catch (_: DateTimeException) {
        null
    }

    private companion object {
        const val FRESH_MS = 10_000L

        /** Android may answer this much before the five minutes are over. */
        const val EARLY_MS = 30_000L
        const val SLIP_MS = 30 * 60_000L
        const val REMEMBER_MS = 15_000L
        const val DAY = 24 * 3_600_000L
        const val LOG = "log"
        const val DOUBT = "doubt"
    }
}
