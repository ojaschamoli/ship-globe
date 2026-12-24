package app.shipglobe.position

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.content.Context
import android.content.pm.PackageManager.FEATURE_LOCATION_GPS
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.SystemClock
import java.time.DateTimeException
import java.util.concurrent.CopyOnWriteArrayList

/** Keeps where the ship is. There is one for the whole app: the open page and the recorder both feed it. */
class Navigator(private val context: Context) {
    val time = TrueTime(SystemClock::elapsedRealtime, System::currentTimeMillis, ::internetTime)
    val track = Track(context)

    /** The last position of the ship. */
    var ship: Fix? = track.last(Who.SHIP)
        private set

    /** Where the bow pointed when the ship last moved. */
    var heading: Float? = track.heading()
        private set

    /** The time of the newest saved position of the ship. */
    var savedTime: Long? = ship?.time
        private set

    /** The recorder is running. */
    var recording = false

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
        changed()
    }

    /** Takes a position from the chip. False when it cannot be trusted. */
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
        time.gps(location.time, elapsed)
        foundAt = elapsed
        keep(motion.smooth(fix, elapsed).steady())
        if (savedAt == Long.MIN_VALUE || elapsed - savedAt >= Track.EVERY_MS - EARLY_MS) save(elapsed)
        changed()
        return true
    }

    fun typed(fix: Fix) {
        // Typing again soon corrects a slip.
        ship?.let { if (it.source == Source.TYPED && fix.time - it.time < SLIP_MS) track.remove(it.time) }
        keep(fix)
        save(SystemClock.elapsedRealtime())
        changed()
    }

    /** The app leaves the screen: from here the estimate goes on the next time. */
    fun rest() = save(savedAt)

    private fun keep(fix: Fix) {
        ship = fix
        fix.course?.let { heading = it }
    }

    private fun save(elapsed: Long) {
        val fix = ship ?: return
        savedAt = elapsed
        savedTime = fix.time
        track.add(fix, Who.SHIP)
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
    }
}
