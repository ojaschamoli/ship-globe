package app.shipglobe.position

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FixTest {
    private val filter = FixFilter()

    private fun fix(lat: Double = 12.0, lon: Double = 65.0, accuracy: Float = 8f, speed: Float? = 6f, course: Float? = 90f, time: Long = 0) =
        Fix(time, lat, lon, accuracy, speed, course, Source.GPS)

    @Test
    fun `needs four satellites in use during the last ten seconds`() {
        filter.satellites(used = 4, at = 1_000)
        assertTrue(filter.accepts(fix(), at = 11_000))
        assertFalse(filter.accepts(fix(lat = 12.1), at = 11_001))
        filter.satellites(used = 3, at = 12_000)
        assertFalse(filter.accepts(fix(lat = 12.2), at = 12_000))
    }

    @Test
    fun `does not hold a chip to a count that it never gives`() {
        assertTrue(filter.accepts(fix(), at = 0))
        filter.satellites(used = 0, at = 1_000)
        assertTrue(filter.accepts(fix(lat = 12.1), at = 1_000))
    }

    /** Android does this in deep sleep, while the device lies still. On a moving ship it is wrong. */
    @Test
    fun `refuses an old place that comes again with a new time`() {
        filter.satellites(used = 9, at = 0)
        assertTrue(filter.accepts(fix(time = 0), at = 0))
        assertFalse(filter.accepts(fix(time = 60_000, speed = null, course = null), at = 100))
        assertTrue("the chip itself says that it lies still", filter.accepts(fix(time = 61_000, speed = 0f, course = null), at = 200))
        assertTrue("a new place without a speed", filter.accepts(fix(time = 62_000, lat = 12.001, speed = null, course = null), at = 300))
    }

    @Test
    fun `refuses a place that may be more than a kilometre off`() {
        assertTrue(filter.accepts(fix(accuracy = 1_000f), at = 0))
        assertFalse(filter.accepts(fix(lat = 12.1, accuracy = 1_001f), at = 0))
    }

    @Test
    fun `refuses zero north zero east, which some chips say before they know`() {
        assertFalse(filter.accepts(fix(lat = 0.0, lon = 0.0), at = 0))
        assertTrue("on the equator", filter.accepts(fix(lat = 0.0), at = 0))
    }

    @Test
    fun `below one knot the ship lies still and has no course`() {
        val slow = fix(speed = 0.51f).steady()
        assertEquals(0f, slow.speed)
        assertEquals(null, slow.course)
        assertEquals(fix(speed = 0.52f), fix(speed = 0.52f).steady())
        assertEquals("an unknown speed stays unknown", null, fix(speed = null, course = null).steady().speed)
    }
}
