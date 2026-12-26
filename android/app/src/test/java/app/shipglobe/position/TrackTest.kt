package app.shipglobe.position

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val MINUTE = 60_000L
private const val START = 1_800_000_000_000L

@RunWith(RobolectricTestRunner::class)
class TrackTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private var track = Track(app)

    private fun at(minutes: Int) = Fix(START + minutes * MINUTE, 12.0 + minutes / 1000.0, 65.0, 5f, 6f, 284f, Source.GPS)

    @Test
    fun `positions survive a restart`() {
        val typed = Fix(START, -8.7, 179.9, 200f, null, null, Source.TYPED)
        track.add(typed, Who.SHIP)
        track.add(at(5), Who.SHIP)
        track.close()
        track = Track(app)
        assertEquals(listOf(typed, at(5)), track.since(START))
        assertEquals(listOf(at(5)), track.since(START + 1))
        assertEquals(listOf(typed), track.since(START, START + 1))
        assertEquals(at(5), track.last())
    }

    @Test
    fun `the owner's own way is kept apart from the ship's, and can be given to the other`() {
        for (i in 0..3) track.add(at(i * 5), if (i < 2) Who.SHIP else Who.ME)
        assertEquals(listOf(at(0), at(5)), track.since(0))
        assertEquals(at(5), track.last())
        track.reassign(at(10).time, Who.SHIP)
        assertEquals(4, track.since(0).size)
        track.reassign(at(5).time, Who.ME)
        assertEquals(listOf(at(0)), track.since(0))
    }

    @Test
    fun `the owner's own way is forgotten, the ship's never`() {
        for (i in 0..3) track.add(at(i * 5), if (i < 2) Who.SHIP else Who.ME)
        track.forgetOwner(before = at(15).time)
        track.reassign(0, Who.SHIP)
        assertEquals(listOf(at(0), at(5), at(15)), track.since(0))
    }

    @Test
    fun `a new ship begins without the old one's place and bow`() {
        track.add(at(0), Who.SHIP)
        assertEquals(284f, track.heading(0))
        assertNull(track.last(from = at(1).time))
        assertNull(track.heading(from = at(1).time))
    }

    @Test
    fun `counts how often GPS worked while recording`() {
        val run = track.startRun(START)
        track.alive(run, START, START + 60 * MINUTE)
        // The chip answers a little early or late.
        for (minute in listOf(0, 5, 9, 15, 21, 40, 45)) track.add(at(minute), Who.SHIP)
        assertEquals(Cabin(tries = 12, found = 7, longestGapMin = 19), track.cabin(START, START + 60 * MINUTE))
    }

    @Test
    fun `time without the recorder counts as neither`() {
        val first = track.startRun(START)
        track.alive(first, START, START + 30 * MINUTE)
        track.add(at(2), Who.SHIP)
        // Android stopped it for five hours.
        val second = track.startRun(START + 330 * MINUTE)
        track.alive(second, START + 330 * MINUTE, START + 340 * MINUTE)
        assertEquals(Cabin(tries = 8, found = 1, longestGapMin = 28), track.cabin(START, START + 340 * MINUTE))
    }

    @Test
    fun `only looks at the asked time`() {
        val run = track.startRun(START)
        track.alive(run, START, START + 600 * MINUTE)
        track.add(at(302), Who.SHIP)
        assertEquals(Cabin(tries = 2, found = 1, longestGapMin = 8), track.cabin(START + 300 * MINUTE, START + 310 * MINUTE))
        assertEquals(Cabin(0, 0, 0), track.cabin(START + 700 * MINUTE, START + 800 * MINUTE))
    }
}
