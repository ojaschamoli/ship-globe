package app.shipglobe.position

import app.shipglobe.position.Reason.JUMP
import app.shipglobe.position.Reason.SPEED
import app.shipglobe.position.Reason.TIME
import app.shipglobe.position.Verdict.FAKE
import app.shipglobe.position.Verdict.GOOD
import app.shipglobe.position.Verdict.WAIT
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.math.cos
import kotlin.math.sin

@RunWith(RobolectricTestRunner::class)
class DoubtTest {
    private var doubt = Doubt()
    private var elapsed = 5_000_000L
    private var utc = 1_800_000_000_000L
    /** Whether the internet has told the time. */
    private var internet = true
    /** The ship lies, or its owner is already away from it. */
    private var apart = false
    private var land = false

    /** GPS says that the ship is this many miles north and east of where the test began. @param clock seconds that its time is off */
    private fun hear(north: Double, east: Double = 0.0, after: Int = 1, knots: Double = 12.0, clock: Int = 0): Verdict {
        elapsed += after * 1_000L
        utc += after * 1_000L
        val fix = Fix(utc + clock * 1_000L, 36 + north / 60, 14 + east / 60 / cos(Math.toRadians(36 + north / 60)), 5f, knots.toFloat() * KNOT, 0f, Source.GPS)
        return doubt.judge(fix, elapsed, utc, if (internet) utc else null, apart, land)
    }

    /** The same place for some seconds. */
    private fun keep(seconds: Int, north: Double, east: Double = 0.0, knots: Double = 12.0, clock: Int = 0) = (1..seconds).map { hear(north, east, knots = knots, clock = clock) }.last()

    private val why get() = doubt.alarm?.why

    /** Miles that the ship has made after some seconds. */
    private fun made(seconds: Int) = 12.0 * seconds / 3600

    @Test
    fun `a jump of 40 miles in ten minutes looks fake`() {
        hear(0.0)
        assertEquals(WAIT, hear(40.0, after = 600))
        assertEquals(WAIT, keep(9, 40.0))
        assertNull(doubt.alarm)
        assertEquals(FAKE, hear(40.0))
        assertEquals(JUMP, why)
        assertEquals(40, doubt.alarm!!.miles)
        assertEquals("since the first of these positions", utc - 10_000, doubt.alarm!!.since)
        assertEquals("what GPS says now", 36 + 40.0 / 60, doubt.alarm!!.here.lat, 1e-9)
    }

    @Test
    fun `one wild second is no reason to warn, and is not taken either`() {
        hear(0.0)
        repeat(5) {
            assertEquals(WAIT, hear(300.0))
            assertEquals(GOOD, hear(0.0, after = 20))
        }
        assertNull(doubt.alarm)
    }

    @Test
    fun `35 knots for ten seconds looks fake`() {
        hear(0.0)
        assertEquals(WAIT, keep(10, 0.0, knots = 35.0))
        assertNull(doubt.alarm)
        assertEquals(FAKE, hear(0.0, knots = 35.0))
        assertEquals(SPEED, why)
        assertNull(doubt.alarm!!.miles)
        hear(0.0)
        assertEquals("the ship is as slow as before", FAKE, keep(59, 0.0))
        assertEquals(GOOD, hear(0.0))
    }

    @Test
    fun `a ship makes up to 30 knots`() {
        assertEquals(GOOD, keep(60, 0.0, knots = 29.9))
    }

    @Test
    fun `a time that is more than a minute off looks fake`() {
        for (off in listOf(70, -70)) {
            doubt = Doubt()
            assertEquals(WAIT, keep(10, 0.0, clock = off))
            assertEquals(FAKE, hear(0.0, clock = off))
            assertEquals(TIME, why)
            assertEquals(FAKE, keep(60, 0.0))
            assertEquals(GOOD, hear(0.0))
        }
    }

    @Test
    fun `59 seconds off is not yet wrong, and without internet nobody can tell`() {
        assertEquals(GOOD, keep(60, 0.0, clock = 59))
        internet = false
        assertEquals(GOOD, keep(60, 0.0, clock = 7_200))
    }

    @Test
    fun `after hours or days without GPS the ship can be far away`() {
        hear(0.0)
        assertEquals(GOOD, hear(60.0, after = 3 * 3_600))
        assertEquals(GOOD, hear(60.0, east = 1_500.0, after = 5 * 86_400))
    }

    @Test
    fun `counts the time without GPS also when the app was closed or the clock is wrong`() {
        for (online in listOf(true, false)) {
            doubt = Doubt()
            internet = online
            hear(0.0)
            doubt = Doubt(JSONObject(doubt.save().toString()))
            // Android counts from zero again after a restart of the device.
            elapsed = 40_000
            assertEquals(GOOD, hear(60.0, after = 3 * 3_600))
            doubt = Doubt(JSONObject(doubt.save().toString()))
            assertEquals(WAIT, hear(160.0, after = 3 * 3_600))
        }
        internet = true
        doubt = Doubt(JSONObject(doubt.save().toString()))
        keep(11, 160.0, clock = 86_400)
        assertEquals("a fake date does not explain a jump", JUMP, why)
    }

    @Test
    fun `is over after a minute of positions that make sense`() {
        hear(0.0)
        keep(11, 140.0)
        assertEquals(FAKE, keep(60, 0.01))
        assertEquals(JUMP, why)
        assertEquals("one that does not begins it again", FAKE, hear(140.0))
        assertEquals(FAKE, keep(60, 0.02))
        assertEquals(GOOD, hear(0.02))
        assertNull(doubt.alarm)
        assertEquals(GOOD, keep(60, 0.03))
    }

    @Test
    fun `with a position every five minutes, the second that makes sense ends it`() {
        hear(0.0)
        keep(11, 140.0)
        assertEquals(FAKE, hear(1.0, after = 300))
        assertEquals(GOOD, hear(2.0, after = 300))
    }

    /** After some hours a ship could well have sailed there. */
    @Test
    fun `a fake place stays fake, however long it lasts`() {
        hear(0.0)
        keep(11, 30.0)
        for (i in 1..200) {
            assertEquals("after ${i * 5} minutes", FAKE, hear(30 + 2 * sin(i / 3.0), east = 2 * cos(i / 3.0), after = 300, knots = 25.0))
        }
        assertEquals(30, doubt.alarm!!.miles)
        assertEquals("the ship was at anchor all the time", FAKE, hear(0.0, knots = 0.0))
        assertEquals(GOOD, keep(60, 0.0, knots = 0.0))
    }

    @Test
    fun `a fake place that comes nearer stays fake`() {
        hear(0.0, knots = 0.0)
        keep(11, 30.0)
        for (i in 1..200) assertEquals("after ${i * 5} minutes", FAKE, hear(30 - i * 0.1, after = 300, knots = 1.2))
    }

    @Test
    fun `when it ends, the ship has sailed on`() {
        for ((north, east) in listOf(60.0 to 0.0, 45.0 to 30.0, -20.0 to -50.0)) {
            doubt = Doubt()
            hear(0.0)
            keep(11, 5.0, east = 80.0, knots = 0.0)
            repeat(60) { hear(5.0, east = 80.0, after = 300, knots = 0.0) }
            assertEquals(FAKE, hear(north, east))
            assertEquals("$north north, $east east", GOOD, keep(60, north, east))
        }
    }

    @Test
    fun `when it ends, the ship can be far beyond the fake place`() {
        hear(0.0)
        keep(11, 40.0, east = 30.0, knots = 0.0)
        repeat(120) { hear(40.0, east = 30.0, after = 300, knots = 0.0) }
        assertEquals(FAKE, hear(118.0, east = 3.0))
        assertEquals(GOOD, keep(60, 118.0, east = 3.0))
    }

    @Test
    fun `is still fake after the app was closed`() {
        hear(0.0)
        keep(11, 30.0)
        val before = doubt.alarm
        doubt = Doubt(JSONObject(doubt.save().toString()))
        assertEquals(before, doubt.alarm)
        assertEquals(FAKE, hear(30.0, after = 5 * 3_600))
        assertEquals(FAKE, keep(300, 30.0))
        hear(0.0)
        assertEquals(GOOD, keep(60, 0.0))
    }

    @Test
    fun `a jump says more than a high speed`() {
        hear(0.0)
        for (i in 0..11) hear(i * 0.012, knots = 45.0)
        assertEquals(SPEED, why)
        hear(8.0, knots = 45.0)
        assertEquals(JUMP, why)
        assertEquals(8, doubt.alarm!!.miles)
    }

    @Test
    fun `the owner trusts GPS, so the next position counts`() {
        hear(0.0)
        keep(11, 140.0)
        doubt.trust()
        assertNull(doubt.alarm)
        assertEquals(GOOD, keep(120, 140.0))
        assertEquals("the old place is now a jump", FAKE, keep(11, 0.0))
        assertEquals(140, doubt.alarm!!.miles)
    }

    @Test
    fun `what the owner trusts is not reported again before it was right once`() {
        keep(11, 0.0, knots = 40.0, clock = 90)
        doubt.trust()
        assertEquals(GOOD, keep(300, 0.0, knots = 40.0, clock = 90))
        doubt = Doubt(JSONObject(doubt.save().toString()))
        assertEquals("also after the app was closed", GOOD, keep(300, 0.0, knots = 40.0, clock = 90))
        assertEquals("the time is right again", GOOD, hear(0.0, knots = 40.0))
        keep(11, 0.0, knots = 40.0, clock = 90)
        assertEquals(TIME, why)
    }

    @Test
    fun `an owner who leaves a ship at its berth goes as fast as a car, a train or a launch`() {
        apart = true
        hear(0.0, knots = 0.0)
        for (i in 1..20) assertEquals(GOOD, hear(i * 5.0, after = 300, knots = 60.0))
        assertEquals("but nobody goes 40 miles in a second", FAKE, keep(11, 140.0))
        assertEquals(JUMP, why)
    }

    @Test
    fun `a high speed on land is for the log to judge`() {
        hear(0.0)
        land = true
        assertEquals(GOOD, hear(30.0, after = 4 * 3_600, knots = 55.0))
        for (i in 1..60) assertEquals(GOOD, hear(30 + i * 0.015, knots = 55.0))
    }

    @Test
    fun `without the ship every position is as good as another`() {
        hear(0.0)
        keep(11, 140.0)
        doubt.forget()
        assertNull(doubt.alarm)
        assertEquals(GOOD, hear(-3_000.0))
    }

    @Test
    fun `knows how far it is around the planet`() {
        fun at(lat: Double, lon: Double) = Fix(0, lat, lon, 5f, null, null, Source.GPS)
        assertEquals(20 * 60 * 1852.0, metres(at(0.0, 170.0), at(0.0, -170.0)), 3_000.0)
        // Over the pole, not along the parallel.
        assertEquals(20 * 60 * 1852.0, metres(at(80.0, 0.0), at(80.0, 180.0)), 3_000.0)
        assertEquals(11.1, metres(at(50.0, 0.0), at(50.0001, 0.0)), 0.1)
        assertTrue(metres(at(-33.0, 151.0), at(-33.0, 151.0)) == 0.0)
    }
}
