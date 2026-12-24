package app.shipglobe.position

import org.junit.Assert.assertEquals
import org.junit.Test

private const val HOUR = 3_600_000L
private const val UTC = 1_800_000_000_000L

class TrueTimeTest {
    private var elapsed = 5_000L
    private var clock = UTC + 5 * HOUR + HOUR / 2
    private var network: Long? = null
    private val time = TrueTime(elapsed = { elapsed }, device = { clock }, network = { network })

    /** Crews set their clocks by hand to ship's time, and then the device's idea of UTC is hours wrong. */
    @Test
    fun `follows GPS, not a clock that is five and a half hours fast`() {
        time.gps(time = UTC, elapsed = 5_000)
        assertEquals(UTC, time.now())
    }

    @Test
    fun `keeps running between two positions`() {
        time.gps(time = UTC, elapsed = 4_000)
        elapsed += 10 * HOUR
        assertEquals(UTC + 1_000 + 10 * HOUR, time.now())
    }

    @Test
    fun `does not mind when the clock is changed later`() {
        time.gps(time = UTC, elapsed = 5_000)
        clock -= 3 * HOUR
        assertEquals(UTC, time.now())
    }

    @Test
    fun `without GPS it takes the time from the internet, then the device's own`() {
        assertEquals(clock, time.now())
        network = UTC
        assertEquals(UTC, time.now())
        time.gps(time = UTC + 7, elapsed = 5_000)
        assertEquals(UTC + 7, time.now())
    }
}
