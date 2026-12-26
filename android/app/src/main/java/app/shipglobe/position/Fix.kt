package app.shipglobe.position

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

enum class Source { GPS, TYPED }

const val KNOT = 0.514444f

/** Where the device was at one moment. */
data class Fix(
    /** UTC in ms since 1970, by GPS and never by the device's clock. */
    val time: Long,
    val lat: Double,
    val lon: Double,
    /** Metres. */
    val accuracy: Float,
    /** Metres a second, null when unknown. */
    val speed: Float?,
    /** Degrees from north, null when unknown or lying still. */
    val course: Float?,
    val source: Source,
) {
    /** GPS always finds a little speed and some course, also for a ship at its berth. */
    fun steady(): Fix = if (speed != null && speed < KNOT) copy(speed = 0f, course = null) else this

    /** The ship some seconds later, if it goes on as it was. After a day nobody can tell any more. */
    fun after(seconds: Double): Fix {
        val way = Math.toDegrees((speed ?: 0f) * min(seconds, 86_400.0) / RADIUS)
        val to = Math.toRadians((course ?: return this).toDouble())
        return copy(lat = lat + way * cos(to), lon = lon + way * sin(to) / cos(Math.toRadians(lat)))
    }
}

/** The distance between two positions over the planet. */
fun metres(a: Fix, b: Fix): Double {
    val north = sin(Math.toRadians(b.lat - a.lat) / 2)
    val east = sin(Math.toRadians(b.lon - a.lon) / 2)
    return 2 * RADIUS * asin(sqrt(north * north + cos(Math.toRadians(a.lat)) * cos(Math.toRadians(b.lat)) * east * east).coerceAtMost(1.0))
}

private const val RADIUS = 6_371_000.0

/** Decides what counts as a position from the satellites. Times are ms since the device started. */
class FixFilter {
    private var used = 0
    private var usedAt = 0L
    /** Some chips never say which satellites they use. Then the count proves nothing. */
    private var counts = false
    private var last: Fix? = null

    fun satellites(used: Int, at: Long) {
        this.used = used
        usedAt = at
        if (used > 0) counts = true
    }

    fun accepts(fix: Fix, at: Long): Boolean {
        if (fix.accuracy > MOST_METRES || (fix.lat == 0.0 && fix.lon == 0.0)) return false
        if (counts && (used < ENOUGH || at - usedAt > FRESH_MS)) return false
        // Android repeats the last place with a new time while the device lies still in deep sleep.
        val repeated = fix.speed == null && fix.lat == last?.lat && fix.lon == last?.lon
        if (repeated) return false
        last = fix
        return true
    }

    private companion object {
        const val MOST_METRES = 1_000f
        const val ENOUGH = 4
        const val FRESH_MS = 10_000L
    }
}
