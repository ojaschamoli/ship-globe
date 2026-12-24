package app.shipglobe.position

import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The page reads these as Status and Fix, in src/native/position.ts. */
@RunWith(RobolectricTestRunner::class)
class PositionJsonTest {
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
        for (name in listOf("ship", "me", "heading")) assertTrue(name, status.has(name) && status.isNull(name))
        assertEquals("aboard", status.getString("mode"))
    }

    @Test
    fun `reads what the page sends for a typed position`() {
        val fix = fixFrom(JSONObject("""{"time":1800000000000,"lat":18.7,"lon":65,"accuracy":200,"speedKn":0,"course":null,"source":"typed"}"""))
        assertEquals(Fix(1_800_000_000_000, 18.7, 65.0, 200f, 0f, null, Source.TYPED), fix)
    }
}
