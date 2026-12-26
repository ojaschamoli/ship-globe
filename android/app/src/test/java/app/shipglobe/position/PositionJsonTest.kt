package app.shipglobe.position

import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The page reads these as Status and Fix, in src/native/position.ts. */
@RunWith(RobolectricTestRunner::class)
class PositionJsonTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    @Test
    fun `a position goes to the page and back`() {
        val fix = Fix(1_800_000_000_123, -18.701667, 65.173333, 8f, 6.5f, 284.5f, Source.GPS)
        val json = fix.json()
        assertEquals(12.63, json.getDouble("speedKn"), 0.01)
        assertEquals("gps", json.getString("source"))
        assertEquals(fix, fixFrom(JSONObject(json.toString())))
    }

    @Test
    fun `what is not known is null, not missing`() {
        val json = Fix(1, 1.0, 2.0, 200f, null, null, Source.TYPED).json()
        assertTrue(json.has("speedKn") && json.isNull("speedKn"))
        assertTrue(json.has("course") && json.isNull("course"))
        val status = Navigator(ApplicationProvider.getApplicationContext()).status()
        for (name in listOf("ship", "me", "heading", "open", "saved", "doubt")) assertTrue(name, status.has(name) && status.isNull(name))
        assertEquals("aboard", status.getString("mode"))
    }

    @Test
    fun `the page hears of a ship and an owner in two places`() {
        val navigator = Navigator(ApplicationProvider.getApplicationContext(), COAST)
        navigator.typed(Fix(1_800_000_000_000, 0.15, 10.05, 200f, 0f, null, Source.TYPED))
        navigator.located(place(0.25, 10.05, minute = 60))
        val asked = navigator.status()
        assertEquals("notSure", asked.getString("open"))
        assertEquals(0.15, asked.getJSONObject("ship").getDouble("lat"), 0.0)
        assertEquals(0.25, asked.getJSONObject("me").getDouble("lat"), 0.0)
        navigator.choose(Mode.ASHORE)
        val answered = navigator.status()
        assertEquals("ashore", answered.getString("mode"))
        assertTrue(answered.isNull("open"))
        assertEquals("since they were last on board for sure", 1_800_000_000_000, answered.getLong("since"))
        navigator.choose(Mode.LEFT)
        assertEquals("left", navigator.status().getString("mode"))
    }

    @Test
    fun `the page hears why GPS looks fake, and what it says`() {
        val navigator = Navigator(ApplicationProvider.getApplicationContext(), COAST)
        navigator.located(place(12.0, 65.0, minute = 0))
        navigator.located(place(14.0, 65.0, minute = 5))
        assertTrue("not sure yet", navigator.status().isNull("doubt"))
        navigator.located(place(14.0, 65.0, minute = 10))
        val doubt = JSONObject(navigator.status().toString()).getJSONObject("doubt")
        assertEquals("jump", doubt.getString("why"))
        assertEquals(1_800_000_300_000, doubt.getLong("since"))
        assertEquals(120, doubt.getInt("miles"))
        assertEquals(14.0, doubt.getDouble("lat"), 0.0)
        assertEquals(65.0, doubt.getDouble("lon"), 0.0)
        assertEquals(12.0, navigator.status().getJSONObject("ship").getDouble("lat"), 0.0)
        navigator.trust()
        assertTrue(navigator.status().isNull("doubt"))
    }

    @Test
    fun `only a jump has miles`() {
        val navigator = Navigator(ApplicationProvider.getApplicationContext(), COAST)
        repeat(2) { navigator.located(place(12.0, 65.0, minute = it * 5).apply { speed = 20f }) }
        val doubt = navigator.status().getJSONObject("doubt")
        assertEquals("speed", doubt.getString("why"))
        assertTrue(doubt.has("miles") && doubt.isNull("miles"))
    }

    @Test
    fun `reads what the page sends for a typed position`() {
        val fix = fixFrom(JSONObject("""{"time":1800000000000,"lat":18.7,"lon":65,"accuracy":200,"speedKn":0,"course":null,"source":"typed"}"""))
        assertEquals(Fix(1_800_000_000_000, 18.7, 65.0, 200f, 0f, null, Source.TYPED), fix)
    }
}
