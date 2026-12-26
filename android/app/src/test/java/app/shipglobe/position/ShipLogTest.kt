package app.shipglobe.position

import app.shipglobe.position.Mode.ABOARD
import app.shipglobe.position.Mode.ASHORE
import app.shipglobe.position.Mode.LEFT
import app.shipglobe.position.News.BackAboard
import app.shipglobe.position.News.NotSure
import app.shipglobe.position.News.Sailed
import app.shipglobe.position.News.StillAway
import app.shipglobe.position.News.WentAshore
import app.shipglobe.position.Who.ME
import app.shipglobe.position.Who.SHIP
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.json.JSONObject
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.nio.ByteBuffer
import java.util.Random
import java.util.TreeMap
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt

private const val DEGREE = 111_195.0
private const val HOUR = 3_600_000L

private fun metres(a: Fix, lat: Double, lon: Double) = hypot((a.lat - lat) * DEGREE, (a.lon - lon) * DEGREE * cos(Math.toRadians(lat)))

/**
 * The device travels, and the recorder looks for GPS as often as the log asks for it.
 * @param forgetful Android closes the app after every position
 */
private class Trip(private val water: Water = COAST, var lat: Double = BERTH_LAT, var lon: Double = BERTH_LON, private val forgetful: Boolean = false) {
    /** Whose every saved position is. */
    val rows = TreeMap<Long, Who>()
    val news = mutableListOf<News>()
    private val give = { from: Long, who: Who -> rows.tailMap(from).keys.forEach { rows[it] = who } }
    var ship = ShipLog(water, give = give)
        private set
    var time = 1_800_000_000_000L
    /** Runs since then. Null when it is off, and then the app only looks while it is open. */
    var recorder: Long? = time
    var gps = true
    /** How many positions were shown apart from the ship. */
    var apart = 0
    private var due = 0L
    private val random = Random(7)
    /** On none of these trips is GPS fake. */
    private val doubt = Doubt()
    private var judged = ABOARD

    val state get() = ship.state
    val shown get() = state.ship!!

    fun see(speed: Double = 0.0) {
        val here = Fix(
            time = time,
            lat = lat + random.nextGaussian() * 8 / DEGREE,
            lon = lon + random.nextGaussian() * 8 / DEGREE / cos(Math.toRadians(lat)),
            accuracy = 12f,
            speed = (speed * KNOT).toFloat(),
            course = null,
            source = Source.GPS,
        )
        if (state.mode != judged) doubt.forget()
        if (state.mode != ABOARD) doubt.take(here, time)
        else assertEquals("GPS looks fake at $lat $lon with $speed knots", Verdict.GOOD, doubt.judge(here, time, time, time, ship.apart, ship.onLand(here)))
        ship.add(here, recorder)?.let { news += it }
        if (state.mode != judged) doubt.forget()
        judged = state.mode
        if (state.me != null) apart++
        rows[time] = if (state.me == null) SHIP else ME
        if (forgetful) ship = ShipLog(water, JSONObject(ship.save().toString()), give = give)
        due = time + when {
            ship.eager(time) -> 20_000L
            state.mode == ASHORE -> 600_000L
            else -> 300_000L
        }
    }

    private fun step(speed: Double) {
        time += 10_000
        if (gps && time >= due) see(speed)
        ship.look(time)?.let { news += it }
    }

    fun stay(minutes: Int) = repeat(minutes * 6) { step(0.0) }

    fun go(toLat: Double, toLon: Double, knots: Double) {
        val (fromLat, fromLon) = lat to lon
        val steps = ceil(hypot((toLat - lat) * DEGREE, (toLon - lon) * DEGREE * cos(Math.toRadians(lat))) / (knots * KNOT * 10)).toInt()
        for (i in 1..steps) {
            lat = fromLat + (toLat - fromLat) * i / steps
            lon = fromLon + (toLon - fromLon) * i / steps
            step(knots)
        }
    }

    /** Leaves its berth or anchorage as a loaded tanker does. */
    fun sail(toLat: Double, toLon: Double) {
        val whole = hypot(toLat - lat, toLon - lon) * DEGREE
        val (fromLat, fromLon) = lat to lon
        for ((metres, knots) in listOf(200 to 2.0, 600 to 5.0, 1500 to 8.0)) go(fromLat + (toLat - fromLat) * metres / whole, fromLon + (toLon - fromLon) * metres / whole, knots)
        go(toLat, toLon, 12.0)
    }

    /** Through the gate on foot and then by car, into the town. */
    fun taxi() {
        go(BERTH_LAT, 10.0470, 2.5)
        stay(4)
        go(BERTH_LAT, 10.0050, 22.0)
    }

    fun shipIsAt(lat: Double, lon: Double, within: Int) = assertTrue("the ship is ${metres(shown, lat, lon).roundToInt()} m off", metres(shown, lat, lon) <= within)
}

class ShipLogTest {
    @Test
    fun `on the motorway right after coming alongside`() {
        val trip = Trip(lon = 10.4)
        trip.stay(5)
        trip.go(BERTH_LAT, BERTH_LON, 12.0)
        trip.stay(12)
        trip.go(BERTH_LAT, 10.0470, 2.5)
        trip.go(BERTH_LAT, 9.9050, 60.0)
        assertEquals(ASHORE, trip.state.mode)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, within = 400)
    }

    @Test
    fun `the first position for hours is on the gangway`() {
        val trip = Trip(lon = 10.4)
        trip.stay(5)
        trip.gps = false
        trip.go(BERTH_LAT, BERTH_LON, 12.0)
        trip.stay(30)
        trip.gps = true
        trip.go(BERTH_LAT, 10.0470, 2.5)
        trip.go(BERTH_LAT, 9.9050, 60.0)
        assertEquals(ASHORE, trip.state.mode)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, within = 400)
    }

    @Test
    fun `the app is opened again on the motorway`() {
        for (watched in listOf(true, false)) {
            val trip = Trip(lon = 10.4)
            if (!watched) trip.recorder = null
            trip.stay(5)
            // The cabin has no GPS, or the app is closed: nobody sees the ship come in.
            trip.gps = false
            trip.go(BERTH_LAT, BERTH_LON, 12.0)
            trip.stay(120)
            trip.go(BERTH_LAT, 10.0300, 20.0)
            trip.gps = true
            trip.go(BERTH_LAT, 9.9050, 60.0)
            assertEquals(ASHORE, trip.state.mode)
        }
    }

    @Test
    fun `with a fast launch from the anchorage`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(180)
        trip.go(BERTH_LAT, 10.0520, 34.0)
        trip.stay(3)
        trip.go(BERTH_LAT, 10.0050, 22.0)
        assertEquals(ASHORE, trip.state.mode)
        trip.shipIsAt(BERTH_LAT, ANCHORAGE_LON, within = 100)
    }

    @Test
    fun `a taxi from the berth leaves the ship there`() {
        val trip = Trip()
        trip.stay(180)
        val left = trip.time
        while (trip.news.isEmpty() && trip.lon > 10.0) {
            if (trip.lon > 10.0470) trip.go(BERTH_LAT, trip.lon - 0.0002, 2.5) else trip.go(BERTH_LAT, trip.lon - 0.0005, 22.0)
        }
        assertEquals(listOf(WentAshore), trip.news)
        assertEquals(WentAshore, trip.state.open)
        assertEquals(ASHORE, trip.state.mode)
        val far = metres(trip.state.me!!, BERTH_LAT, BERTH_LON)
        assertTrue("noticed after $far m", far in 1000.0..1500.0)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 30)
        assertTrue(trip.shown.time in left - 300_000..left + 600_000)
        // Every position since then is the owner's.
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
        assertTrue(trip.rows.headMap(trip.shown.time + 1).values.all { it == SHIP })
    }

    @Test
    fun `walking on deck does not turn the ship`() {
        val trip = Trip()
        trip.stay(180)
        fun moving(knots: Float) = Fix(trip.time + 1_000, BERTH_LAT, BERTH_LON + 0.0005, 8f, knots * KNOT, 180f, Source.GPS)
        trip.ship.add(moving(2.6f), trip.recorder)
        assertEquals(0f, trip.shown.speed)
        assertNull(trip.shown.course)
        trip.ship.add(moving(4f), trip.recorder)
        assertEquals("leaving its berth", 180f, trip.shown.course)
    }

    @Test
    fun `walks along the quay do not move the berth`() {
        val trip = Trip()
        trip.stay(180)
        repeat(4) {
            trip.go(BERTH_LAT + 0.0025, BERTH_LON, 2.5)
            trip.stay(1)
            trip.go(BERTH_LAT, BERTH_LON, 2.5)
        }
        trip.go(BERTH_LAT + 0.0025, BERTH_LON, 2.5)
        trip.go(BERTH_LAT + 0.0025, 10.0050, 22.0)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 25)
    }

    @Test
    fun `sailing takes the ship along, and is told once`() {
        val trip = Trip()
        trip.stay(180)
        trip.sail(BERTH_LAT, 10.15)
        assertEquals("can be taken back for a while", Sailed, trip.state.open)
        trip.go(BERTH_LAT, 10.6, 12.0)
        trip.go(-0.5, 11.5, 13.0)
        assertNull(trip.state.open)
        assertEquals(listOf(Sailed), trip.news)
        assertEquals(ABOARD, trip.state.mode)
        assertEquals("never shown apart", 0, trip.apart)
        trip.shipIsAt(trip.lat, trip.lon, 2_500)
        assertTrue(trip.rows.values.all { it == SHIP })
    }

    @Test
    fun `a ship in a narrow river stays a ship, also where the map is wrong`() {
        val trip = Trip(lat = 0.0673, lon = 9.905)
        trip.go(0.0673, 10.15, 8.0)
        assertEquals(emptyList<News>(), trip.news)
        assertEquals(ABOARD, trip.state.mode)
        assertTrue(trip.rows.values.all { it == SHIP })
    }

    @Test
    fun `with the app open in that river nothing changes either`() {
        val trip = Trip(lat = 0.0673, lon = 9.95)
        repeat(9_000) {
            trip.time += 1_000
            trip.lon += 8 * KNOT / DEGREE
            trip.see(8.0)
        }
        assertEquals(emptyList<News>(), trip.news)
        assertNull(trip.state.me)
    }

    @Test
    fun `real channels and canals are no town`() {
        for ((name, way) in WAYS) {
            val trip = Trip(water = realWater(), lat = way[0].first, lon = way[0].second)
            trip.stay(120)
            way.drop(1).forEachIndexed { i, (lat, lon) -> trip.go(lat, lon, listOf(2.5, 5.0).getOrElse(i) { 8.0 }) }
            assertTrue("$name: ${trip.news}", trip.news.all { it == Sailed } && trip.news.size <= 1)
            assertEquals(name, ABOARD, trip.state.mode)
            assertTrue("$name: ${trip.rows.values.count { it == ME }} of ${trip.rows.size} are not the ship's", trip.rows.values.all { it == SHIP })
            assertEquals("$name: shown apart", 0, trip.apart)
        }
    }

    @Test
    fun `a slow launch from the anchorage and then a taxi leave the ship at its anchorage`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(600)
        trip.go(BERTH_LAT, 10.0502, 7.0)
        trip.stay(8)
        trip.taxi()
        assertEquals(WentAshore, trip.news.last())
        trip.shipIsAt(BERTH_LAT, ANCHORAGE_LON, 40)
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
    }

    @Test
    fun `a fast launch is not the ship`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(600)
        trip.go(BERTH_LAT, 10.09, 18.0)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, ANCHORAGE_LON, 40)
    }

    @Test
    fun `a ship from the anchorage to its berth stays there when its owner goes ashore`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(600)
        trip.sail(BERTH_LAT, 10.06)
        trip.go(BERTH_LAT, BERTH_LON, 2.0)
        trip.stay(150)
        trip.taxi()
        assertEquals(listOf(Sailed, WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
    }

    @Test
    fun `swinging at anchor changes nothing`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        val (lat, lon) = trip.lat to trip.lon
        for (minute in 0 until 1_440) {
            // 330 metres of chain and ship, half round with every tide.
            val turned = Math.PI * (minute / 360) + Math.PI * (minute % 360).coerceAtMost(40) / 40
            trip.lat = lat + 330 * Math.sin(turned) / DEGREE
            trip.lon = lon + 330 * cos(turned) / DEGREE
            trip.stay(1)
            trip.shipIsAt(trip.lat, trip.lon, 200)
        }
        assertEquals(emptyList<News>(), trip.news)
        assertEquals(0, trip.apart)
    }

    @Test
    fun `ten minutes at the berth again means on board`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.stay(120)
        trip.go(BERTH_LAT, 10.0470, 22.0)
        trip.go(BERTH_LAT, BERTH_LON, 2.5)
        val back = trip.time
        trip.stay(40)
        assertEquals(listOf(WentAshore, BackAboard), trip.news)
        assertNull(trip.state.open)
        assertEquals(ABOARD, trip.state.mode)
        assertNull(trip.state.me)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        assertTrue(trip.rows.tailMap(back + 600_000).values.all { it == SHIP })
        assertTrue("the way back was not the ship's", trip.rows.subMap(back - 1_200_000, back - 300_000).values.all { it == ME })
        trip.taxi()
        assertEquals(listOf(WentAshore, BackAboard, WentAshore), trip.news)
    }

    @Test
    fun `passing by the ship is not going on board`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.stay(60)
        trip.go(BERTH_LAT, 10.0490, 22.0)
        trip.stay(5)
        trip.go(BERTH_LAT, 10.0050, 22.0)
        trip.stay(60)
        assertEquals(listOf(WentAshore), trip.news)
    }

    @Test
    fun `when GPS ends beside the ship its owner has gone inside`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.stay(60)
        trip.go(BERTH_LAT, BERTH_LON, 15.0)
        trip.stay(9)
        trip.see()
        trip.gps = false
        trip.stay(30)
        assertEquals(listOf(WentAshore, BackAboard), trip.news)
        assertEquals(ABOARD, trip.state.mode)
        assertNull(trip.state.me)
    }

    @Test
    fun `out at sea nobody is ashore`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.gps = false
        trip.lat = -0.2
        trip.lon = 10.9
        trip.stay(600)
        trip.gps = true
        trip.go(-0.3, 11.2, 12.0)
        assertEquals(listOf(WentAshore, Sailed), trip.news)
        assertEquals(ABOARD, trip.state.mode)
        trip.shipIsAt(trip.lat, trip.lon, 2_500)
        assertEquals(SHIP, trip.rows.lastEntry()!!.value)
    }

    @Test
    fun `an aeroplane is no ship`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.go(-1.0, 12.0, 450.0)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
    }

    private fun unclear() = Trip(lat = 0.15).apply {
        stay(180)
        go(0.23, BERTH_LON, 6.0)
    }

    @Test
    fun `asks once when nothing tells, and shows the ship where it was`() {
        val trip = unclear()
        assertEquals(listOf(NotSure), trip.news)
        assertEquals(NotSure, trip.state.open)
        assertEquals(ABOARD, trip.state.mode)
        trip.shipIsAt(0.15, BERTH_LON, 40)
        assertTrue(metres(trip.state.me!!, 0.15, BERTH_LON) > 5_000)
        trip.go(0.33, BERTH_LON, 6.0)
        assertEquals(listOf(NotSure), trip.news)
    }

    @Test
    fun `on board is the answer`() {
        val trip = unclear()
        trip.ship.choose(ABOARD, trip.time)
        assertNull(trip.state.open)
        assertNull(trip.state.me)
        trip.shipIsAt(trip.lat, trip.lon, 1_000)
        assertTrue(trip.rows.values.all { it == SHIP })
        trip.go(0.33, BERTH_LON, 6.0)
        assertEquals(listOf(NotSure), trip.news)
        trip.shipIsAt(trip.lat, trip.lon, 1_000)
    }

    @Test
    fun `ashore is the answer`() {
        val trip = unclear()
        trip.ship.choose(ASHORE, trip.time)
        assertNull(trip.state.open)
        assertEquals(ASHORE, trip.state.mode)
        trip.shipIsAt(0.15, BERTH_LON, 40)
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
    }

    @Test
    fun `clear signs answer the question as well`() {
        val trip = unclear()
        trip.go(0.23, 10.3, 10.0)
        assertNull(trip.state.open)
        assertNull(trip.state.me)
        trip.shipIsAt(trip.lat, trip.lon, 2_000)
        assertTrue(trip.rows.values.all { it == SHIP })
    }

    @Test
    fun `a day ashore brings one question`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.stay(22 * 60)
        assertEquals(listOf(WentAshore), trip.news)
        trip.stay(2 * 60 + 10)
        assertEquals(StillAway, trip.state.open)
        trip.ship.dismiss()
        assertNull(trip.state.open)
        assertEquals(ASHORE, trip.state.mode)
        trip.stay(48 * 60)
        assertEquals(listOf(WentAshore, StillAway), trip.news)
    }

    @Test
    fun `one tap takes back that the owner went ashore`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.ship.choose(ABOARD, trip.time)
        assertEquals(ABOARD, trip.state.mode)
        assertNull(trip.state.open)
        trip.see()
        assertNull(trip.state.me)
        trip.shipIsAt(trip.lat, trip.lon, 100)
        assertTrue(trip.rows.values.all { it == SHIP })
        // The map must be wrong here. It is not asked again until the ship is under way.
        trip.stay(20)
        trip.go(BERTH_LAT, 10.02, 4.0)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(trip.lat, trip.lon, 1_000)
    }

    @Test
    fun `the same tap after a short trip to the town leaves the trip to its owner`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        trip.stay(30)
        // The last position the app knows is one from the town.
        trip.gps = false
        trip.go(BERTH_LAT, BERTH_LON, 20.0)
        trip.ship.choose(ABOARD, trip.time)
        val back = trip.time
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        trip.gps = true
        trip.stay(60)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        assertTrue(trip.rows.tailMap(back).values.all { it == SHIP })
        assertTrue(trip.rows.subMap(back - 2_400_000, back).values.all { it == ME })
    }

    @Test
    fun `one tap takes back that the ship has sailed`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(600)
        trip.go(BERTH_LAT, 10.09, 7.0)
        assertEquals(listOf(Sailed), trip.news)
        trip.ship.notSailed()
        assertEquals(ASHORE, trip.state.mode)
        assertNull(trip.state.open)
        trip.shipIsAt(BERTH_LAT, ANCHORAGE_LON, 40)
        assertTrue(metres(trip.state.me!!, BERTH_LAT, 10.09) < 1_500)
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
    }

    @Test
    fun `when it has not sailed, the first minutes were its owner's as well`() {
        val trip = Trip()
        trip.stay(180)
        trip.go(BERTH_LAT, BERTH_LON + 0.0036, 2.0)
        val away = trip.time
        trip.sail(BERTH_LAT, 10.15)
        assertEquals(listOf(Sailed), trip.news)
        trip.ship.notSailed()
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        assertEquals(emptyList<Long>(), trip.rows.tailMap(away).filterValues { it == SHIP }.keys.map { (it - away) / 1000 })
    }

    @Test
    fun `without GPS on the way the ship is where GPS comes back`() {
        val trip = Trip()
        trip.stay(180)
        trip.gps = false
        trip.stay(40 * 60)
        // A quay some 580 sea miles away, where there is no map.
        trip.lat = 9.5
        trip.lon = 12.0
        trip.gps = true
        trip.stay(10)
        assertEquals(emptyList<News>(), trip.news)
        trip.shipIsAt(9.5, 12.0, 60)
        assertNull(trip.state.me)
    }

    @Test
    fun `asks at once when the recorder was off meanwhile`() {
        val trip = Trip()
        trip.stay(180)
        trip.gps = false
        trip.recorder = null
        trip.stay(40 * 60)
        trip.lat = 9.5
        trip.lon = 12.0
        trip.see()
        assertEquals(listOf(NotSure), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
    }

    @Test
    fun `at home without the recorder the ship stays where it was`() {
        val trip = Trip()
        trip.recorder = null
        repeat(5) { trip.see(); trip.time += 1_000 }
        trip.time += 30 * HOUR
        trip.lat = 0.03
        trip.lon = 9.95
        repeat(60) { trip.see(); trip.time += 1_000 }
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
    }

    @Test
    fun `coming out of the steel beside a dock the map does not know`() {
        val trip = Trip(lon = 11.0)
        trip.stay(60)
        trip.gps = false
        trip.stay(20 * 60)
        // 300 metres from the water.
        trip.lon = 10.0475
        trip.gps = true
        trip.stay(60)
        assertEquals(emptyList<News>(), trip.news)
        trip.shipIsAt(BERTH_LAT, 10.0475, 40)
        assertNull(trip.state.me)
    }

    @Test
    fun `the first position ashore after days without GPS does not pull the ship into the town`() {
        val trip = Trip(lon = 11.0)
        trip.stay(60)
        trip.gps = false
        trip.stay(20 * 60)
        trip.lon = 10.02
        trip.gps = true
        trip.go(BERTH_LAT, 10.0, 20.0)
        assertEquals(listOf(WentAshore), trip.news)
        trip.shipIsAt(BERTH_LAT, 11.0, 40)
    }

    @Test
    fun `switched by hand, the ship stays where it is`() {
        val trip = Trip()
        trip.stay(180)
        trip.ship.choose(ASHORE, trip.time)
        assertEquals(ASHORE, trip.state.mode)
        trip.stay(60)
        assertEquals("still beside the ship", ASHORE, trip.state.mode)
        trip.taxi()
        trip.stay(30)
        assertEquals(emptyList<News>(), trip.news)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        trip.go(BERTH_LAT, BERTH_LON, 20.0)
        trip.ship.choose(ABOARD, trip.time)
        assertEquals(ABOARD, trip.state.mode)
        assertNull(trip.state.me)
        trip.shipIsAt(BERTH_LAT, BERTH_LON, 40)
        assertTrue("the way in the town stays the owner's", ME in trip.rows.values)
        trip.stay(30)
        assertEquals(SHIP, trip.rows.lastEntry()!!.value)
    }

    @Test
    fun `just off the launch, by hand, the ship is still at its anchorage`() {
        val trip = Trip(lon = ANCHORAGE_LON)
        trip.stay(600)
        trip.go(BERTH_LAT, 10.0502, 7.0)
        trip.stay(5)
        trip.ship.choose(ASHORE, trip.time)
        trip.shipIsAt(BERTH_LAT, ANCHORAGE_LON, 40)
        assertTrue(trip.rows.tailMap(trip.shown.time + 1).values.all { it == ME })
    }

    @Test
    fun `soon after the ship has changed its berth, by hand, it is at the new one`() {
        val trip = Trip()
        trip.stay(600)
        trip.sail(0.08, BERTH_LON)
        trip.stay(20)
        trip.ship.choose(ASHORE, trip.time)
        trip.shipIsAt(0.08, BERTH_LON, 40)
    }

    @Test
    fun `on board again by hand while the ship has moved`() {
        val trip = Trip()
        trip.stay(180)
        trip.ship.choose(ASHORE, trip.time)
        trip.taxi()
        trip.stay(6 * 60)
        trip.lat = 0.01
        trip.lon = BERTH_LON
        trip.stay(11)
        val back = trip.time
        trip.ship.choose(ABOARD, trip.time)
        trip.stay(20)
        trip.shipIsAt(0.01, BERTH_LON, 40)
        assertNull(trip.state.me)
        assertTrue(trip.rows.tailMap(back).values.all { it == SHIP })
        assertTrue(trip.rows.headMap(back - 1_200_000).values.any { it == ME })
    }

    @Test
    fun `after leaving a ship nothing happens by itself, and the next ship starts anew`() {
        val trip = Trip()
        trip.stay(180)
        trip.ship.choose(LEFT, trip.time)
        trip.taxi()
        trip.stay(48 * 60)
        assertEquals(LEFT, trip.state.mode)
        assertNull(trip.state.ship)
        assertTrue(metres(trip.state.me!!, BERTH_LAT, 10.0050) < 100)
        trip.lat = 0.01
        trip.lon = BERTH_LON
        val joined = trip.time
        trip.ship.choose(ABOARD, joined)
        assertNull(trip.state.ship)
        trip.stay(60)
        assertEquals(joined, trip.state.joined)
        assertEquals(emptyList<News>(), trip.news)
        trip.shipIsAt(0.01, BERTH_LON, 40)
        assertTrue(trip.rows.tailMap(joined).values.all { it == SHIP })
    }

    @Test
    fun `a typed position is the ship's`() {
        val trip = Trip()
        trip.stay(180)
        trip.gps = false
        trip.stay(600)
        val typed = Fix(trip.time, -2.0, 12.0, 0f, 6f, 90f, Source.TYPED)
        trip.ship.typed(typed)
        assertEquals(typed, trip.state.ship)
        assertNull(trip.state.me)
        trip.lat = -2.0
        trip.lon = 12.1
        trip.gps = true
        trip.go(-2.0, 12.4, 12.0)
        assertEquals(emptyList<News>(), trip.news)
        trip.shipIsAt(trip.lat, trip.lon, 2_500)
    }

    @Test
    fun `ashore, a typed position moves the ship and not its owner`() {
        val trip = Trip()
        trip.stay(180)
        trip.taxi()
        val me = trip.state.me
        val typed = Fix(trip.time, 0.02, BERTH_LON, 0f, 0f, null, Source.TYPED)
        trip.ship.typed(typed)
        assertEquals(ASHORE, trip.state.mode)
        assertEquals(typed, trip.state.ship)
        assertEquals(me, trip.state.me)
    }

    @Test
    fun `looks often only for the first ten minutes away from the ship`() {
        val trip = Trip()
        trip.stay(180)
        assertFalse(trip.ship.eager(trip.time))
        // To the canteen, 500 metres from the ship.
        trip.go(BERTH_LAT, 10.0457, 2.5)
        trip.stay(3)
        assertTrue(trip.ship.eager(trip.time))
        trip.stay(12)
        assertFalse(trip.ship.eager(trip.time))
        trip.go(BERTH_LAT, BERTH_LON, 2.5)
        trip.stay(12)
        assertFalse(trip.ship.eager(trip.time))
        assertEquals(emptyList<News>(), trip.news)
        trip.go(BERTH_LAT, 10.0457, 2.5)
        trip.stay(3)
        assertTrue("again the next time", trip.ship.eager(trip.time))
    }

    @Test
    fun `positions that are too rough decide nothing`() {
        val trip = Trip()
        trip.stay(180)
        repeat(100) {
            trip.time += 300_000
            trip.ship.add(Fix(trip.time, BERTH_LAT, 10.0410, 600f, 0f, null, Source.GPS), trip.recorder)?.let { news -> trip.news += news }
        }
        assertEquals(emptyList<News>(), trip.news)
        assertEquals(ABOARD, trip.state.mode)
    }
}

@RunWith(RobolectricTestRunner::class)
class ShipLogSavedTest {
    @Test
    fun `goes on as before when Android has closed the app`() {
        val trips = mapOf<String, Trip.() -> Unit>(
            "to the town and back" to { stay(180); taxi(); stay(26 * 60); go(BERTH_LAT, BERTH_LON, 9.0); stay(40); sail(BERTH_LAT, 10.6) },
            "a launch and a taxi" to { lon = ANCHORAGE_LON; stay(600); go(BERTH_LAT, 10.0502, 7.0); stay(8); taxi(); ship.choose(ABOARD, time); stay(60) },
            "the wrong ship" to { stay(180); sail(BERTH_LAT, 10.15); ship.notSailed(); stay(10); ship.choose(ABOARD, time); stay(20) },
            "asked" to { lat = 0.15; stay(180); go(0.23, BERTH_LON, 6.0); ship.choose(ASHORE, time); stay(30); gps = false; stay(60); ship.choose(ABOARD, time); gps = true; stay(20) },
            "off the coast" to { stay(60); gps = false; recorder = null; stay(600); lat = 9.5; see(); stay(5); ship.choose(LEFT, time); stay(20); ship.choose(ABOARD, time); stay(60) },
        )
        for ((name, voyage) in trips) {
            val (plain, forgetful) = listOf(Trip(), Trip(forgetful = true)).onEach { it.voyage() }
            assertEquals(name, plain.news, forgetful.news)
            assertEquals(name, plain.rows, forgetful.rows)
            assertEquals(name, plain.state.rounded(), forgetful.state.rounded())
        }
    }

    private fun State.rounded() = copy(ship = ship?.rounded(), me = me?.rounded())

    /** Speeds are saved in knots. */
    private fun Fix.rounded() = copy(speed = speed?.let { (it * 1000).roundToInt() / 1000f })

    @Test
    fun `an app from before the log starts with the ship of the track`() {
        val ship = Fix(1_800_000_000_000, 12.0, 65.0, 5f, 6f, 90f, Source.GPS)
        assertEquals(State(ship = ship), ShipLog(COAST, null, ship) { _, _ -> }.state)
    }
}

/** Made by npm run data:ports. */
private fun realWater(): Water {
    val file = File("src/main/assets/water.bin")
    assumeTrue(file.exists())
    return Water(ByteBuffer.wrap(file.readBytes()))
}

private fun way(points: String) = points.trim().split(',').map { point -> point.trim().split(' ').map(String::toDouble).let { (lat, lon) -> lat to lon } }

/** From the berth to the sea, and from sea to sea. */
private val WAYS = mapOf(
    "Houston" to way(
        """29.7452 -95.0998, 29.7475 -95.0998, 29.7525 -95.0948, 29.7582 -95.0918, 29.7618 -95.0882, 29.7635 -95.0832, 29.7635 -95.0798, 29.7618 -95.0782,
        29.7608 -95.0732, 29.7492 -95.0625, 29.7492 -95.0585, 29.7432 -95.0525, 29.7432 -95.0398, 29.7265 -95.0232, 29.7232 -95.0215, 29.7078 -95.0215,
        29.7052 -95.0188, 29.7018 -95.0182, 29.7018 -95.0002, 29.6822 -94.9805, 29.6768 -94.9782, 29.5688 -94.9782, 29.4965 -94.9058, 29.4852 -94.9058,
        29.3572 -94.7778, 29.3572 -94.6572, 29.3002 -94.5998""",
    ),
    "Kiel Canal" to way(
        """54.3692 10.1502, 54.3652 10.1488, 54.3652 10.1445, 54.3662 10.1382, 54.3675 10.1358, 54.3682 10.1222, 54.3715 10.1032, 54.3712 10.0878,
        54.3685 10.0772, 54.3602 10.0605, 54.3595 10.0472, 54.3608 10.0302, 54.3598 10.0212, 54.3565 10.0092, 54.3478 9.9928, 54.3442 9.9815,
        54.3418 9.9642, 54.3405 9.9405, 54.3428 9.9235, 54.3605 9.8688, 54.3632 9.8558, 54.3632 9.8032, 54.3615 9.7928, 54.3582 9.7822,
        54.3558 9.7795, 54.3558 9.7778, 54.3462 9.7595, 54.3435 9.7515, 54.3392 9.7452, 54.3245 9.7172, 54.3185 9.7122, 54.3075 9.7118,
        54.3018 9.7075, 54.2988 9.7032, 54.2948 9.6905, 54.2892 9.6552, 54.2858 9.6458, 54.2822 9.6395, 54.2742 9.6315, 54.2275 9.6028,
        54.2152 9.5872, 54.2022 9.5605, 54.1978 9.5492, 54.1958 9.5468, 54.1745 9.4482, 54.1645 9.4175, 54.1608 9.4012, 54.1475 9.3875,
        54.1475 9.3775, 54.0992 9.3292, 54.0618 9.3102, 54.0328 9.3012, 54.0052 9.2948, 53.9902 9.2868, 53.9798 9.2758, 53.9302 9.2072,
        53.9178 9.1918, 53.9178 9.1898, 53.9102 9.1762, 53.9075 9.1685, 53.8972 9.1525, 53.8875 9.1422, 53.8882 9.1402""",
    ),
)
