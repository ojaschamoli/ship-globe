package app.shipglobe.position

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class MotionTest {
    private val motion = Motion()
    private var elapsed = 0L

    private fun after(seconds: Int, speed: Float?, course: Float?): Fix {
        elapsed += seconds * 1000L
        return motion.smooth(Fix(elapsed, 0.0, 0.0, 5f, speed, course, Source.GPS), elapsed)
    }

    @Test
    fun `evens out what the rolling ship adds`() {
        var fix = after(1, 6f, 268f)
        repeat(60) { fix = after(1, if (it % 2 == 0) 6.6f else 5.4f, if (it % 2 == 0) 274f else 262f) }
        assertEquals(6f, fix.speed!!, 0.1f)
        assertEquals(268f, fix.course!!, 1f)
    }

    @Test
    fun `also around north`() {
        var fix = after(1, 6f, 0f)
        repeat(60) { fix = after(1, 6f, if (it % 2 == 0) 354f else 6f) }
        assertTrue("${fix.course}", fix.course!! < 1f || fix.course!! > 359f)
    }

    @Test
    fun `a turn shows within a minute`() {
        repeat(30) { after(1, 6f, 90f) }
        var fix = after(1, 6f, 180f)
        repeat(59) { fix = after(1, 6f, 180f) }
        assertTrue("${fix.course}", abs(fix.course!! - 180f) < 6f)
    }

    @Test
    fun `after a gap only the new values count`() {
        repeat(30) { after(1, 6f, 90f) }
        val fix = after(300, 5f, 200f)
        assertEquals(5f, fix.speed!!, 0.01f)
        assertEquals(200f, fix.course!!, 0.1f)
    }

    @Test
    fun `a ship at rest stops, although the chip gives no course then`() {
        repeat(30) { after(1, 6f, 90f) }
        var fix = after(1, 0f, null)
        repeat(119) { fix = after(1, 0f, null) }
        assertEquals(0f, fix.speed!!, 0.1f)
    }

    @Test
    fun `what the chip does not know stays unknown`() {
        val fix = after(1, null, null)
        assertNull(fix.speed)
        assertNull(fix.course)
    }
}
