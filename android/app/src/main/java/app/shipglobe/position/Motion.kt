package app.shipglobe.position

import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.sin

/** Evens out speed and course over some twenty seconds, as a ship's own GPS does: the rolling makes them jump about. */
class Motion {
    private var north = 0.0
    private var east = 0.0
    private var at: Long? = null

    /** @param elapsed ms since the device was switched on */
    fun smooth(fix: Fix, elapsed: Long): Fix {
        val speed = fix.speed?.toDouble() ?: return fix
        // At rest a chip may give no course.
        val course = Math.toRadians((fix.course ?: if (speed < KNOT) 0f else return fix).toDouble())
        val weight = at?.let { 1 - exp((it - elapsed) / EVEN_MS) } ?: 1.0
        north += (speed * cos(course) - north) * weight
        east += (speed * sin(course) - east) * weight
        at = elapsed
        return fix.copy(speed = hypot(north, east).toFloat(), course = ((Math.toDegrees(atan2(east, north)) + 360) % 360).toFloat())
    }

    private companion object {
        const val EVEN_MS = 20_000.0
    }
}
