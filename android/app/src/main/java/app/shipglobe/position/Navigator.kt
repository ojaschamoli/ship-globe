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
class Navigator internal constructor(private val context: Context) {
    val time = TrueTime(SystemClock::elapsedRealtime, System::currentTimeMillis, ::internetTime)

    /** The last position of the ship. */
    var ship: Fix? = null
        private set

    /** Where the bow pointed when the ship last moved. */
    var heading: Float? = null
        private set

    /** Satellites in sight and in use. */
    var satellites = 0 to 0
        private set

    private val filter = FixFilter()
    private val motion = Motion()
    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private var foundAt = Long.MIN_VALUE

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
        return true
    }

    fun typed(fix: Fix) = keep(fix)

    private fun keep(fix: Fix) {
        ship = fix
        fix.course?.let { heading = it }
        changed()
    }

    /** Android asks a time server now and then, also when the owner sets the clock by hand. */
    private fun internetTime(): Long? = if (Build.VERSION.SDK_INT < 33) null else try {
        SystemClock.currentNetworkTimeClock().millis()
    } catch (_: DateTimeException) {
        null
    }

    companion object {
        private const val FRESH_MS = 10_000L

        @Volatile
        private var only: Navigator? = null

        fun of(context: Context): Navigator = only ?: synchronized(this) { only ?: Navigator(context.applicationContext).also { only = it } }
    }
}
