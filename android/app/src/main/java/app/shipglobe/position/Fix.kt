package app.shipglobe.position

import kotlin.math.cos
import kotlin.math.hypot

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
}

/** The distance between two positions. Good enough up to some hundred kilometres. */
fun metres(a: Fix, b: Fix): Double {
    val east = (b.lon - a.lon + 540) % 360 - 180
    return DEGREE * hypot(b.lat - a.lat, east * cos(Math.toRadians((a.lat + b.lat) / 2)))
}

private const val DEGREE = 111_195.0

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
