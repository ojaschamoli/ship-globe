package app.shipglobe.position

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.app.Application
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Looper
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

private const val UTC = 1_800_000_000_000L

@RunWith(RobolectricTestRunner::class)
class NavigatorTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val manager = app.getSystemService(LocationManager::class.java)
    private val navigator = Navigator(app, COAST)
    private val chip = GpsChip(app, navigator)
    private var told = 0

    @Before
    fun deviceWithGps() {
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_LOCATION_GPS, true)
        shadowOf(manager).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        shadowOf(app).grantPermissions(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION)
        navigator.listen { told++ }
    }

    private fun seen(lat: Double, lon: Double, speed: Float? = 6f, course: Float? = 90f, utc: Long = UTC, provider: String = LocationManager.GPS_PROVIDER, after: Long = 1) {
        ShadowSystemClock.advanceBy(Duration.ofSeconds(after))
        val location = Location(provider).apply {
            latitude = lat
            longitude = lon
            accuracy = 5f
            time = utc
            elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
            speed?.let { setSpeed(it) }
            course?.let { bearing = it }
        }
        shadowOf(manager).simulateLocation(location)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun `a position from the chip moves the ship and sets the time`() {
        chip.start(1_000)
        seen(12.0, 65.0)
        assertEquals(Fix(UTC, 12.0, 65.0, 5f, 6f, 90f, Source.GPS), navigator.ship)
        assertEquals("ok", navigator.gps)
        assertEquals(UTC, navigator.time.now())
        assertTrue(told > 0)
    }

    @Test
    fun `never listens to the network's idea of a place`() {
        shadowOf(manager).setProviderEnabled(LocationManager.NETWORK_PROVIDER, true)
        chip.start(1_000)
        seen(25.0, 56.0, provider = LocationManager.NETWORK_PROVIDER)
        assertNull(navigator.ship)
    }

    @Test
    fun `stops when it is told to, and does not listen twice`() {
        chip.start(1_000)
        chip.start(1_000)
        assertEquals(1, shadowOf(manager).getLocationRequests(LocationManager.GPS_PROVIDER).size)
        chip.stop()
        seen(12.0, 65.0)
        assertNull(navigator.ship)
    }

    @Test
    fun `remembers where the bow pointed when the ship stops`() {
        chip.start(1_000)
        seen(12.0, 65.0, course = 284f)
        seen(12.001, 65.0, speed = 0.3f, course = 17f, after = 300)
        assertEquals(0f, navigator.ship!!.speed)
        assertEquals(284f, navigator.heading)
    }

    @Test
    fun `turns the bow with every position, not only with those it saves`() {
        chip.start(1_000)
        seen(12.0, 65.0, course = 284f)
        seen(12.001, 65.0, course = 90f, after = 200)
        assertEquals(90f, navigator.heading!!, 1f)
    }

    @Test
    fun `knows the last place and bow again after the app was closed`() {
        chip.start(1_000)
        seen(12.0, 65.0, course = 284f)
        seen(12.1, 65.0, speed = 0.3f, course = 17f, utc = UTC + 200_000, after = 200)
        navigator.rest()
        val next = Navigator(app, COAST)
        assertEquals(12.1, next.ship!!.lat, 0.0)
        assertEquals(284f, next.heading)
        assertEquals("the page asks for the saved positions when this is new", next.ship!!.time, next.savedTime)
    }

    @Test
    fun `saves a position every five minutes, however often the chip answers`() {
        chip.start(1_000)
        for (i in 0..600 step 10) seen(12 + i / 1e4, 65.0, utc = UTC + i * 1000L, after = 10)
        // Android may answer up to half a minute early.
        assertEquals(listOf(0L, 270L, 540L), navigator.track.since(0).map { (it.time - UTC) / 1000 })
    }

    @Test
    fun `a typed position counts until GPS has a newer one`() {
        val typed = Fix(UTC, 18.7, 65.2, 200f, null, null, Source.TYPED)
        navigator.typed(typed)
        assertEquals(typed, navigator.ship)
        chip.start(1_000)
        seen(18.8, 65.3, utc = UTC + 5_000)
        assertEquals(Source.GPS, navigator.ship!!.source)
    }

    @Test
    fun `typing again soon corrects the first reading`() {
        fun typed(minutes: Int, lat: Double) = Fix(UTC + minutes * 60_000L, lat, 65.2, 200f, null, null, Source.TYPED)
        navigator.typed(typed(0, 18.7))
        navigator.typed(typed(40, -18.8))
        navigator.typed(typed(42, 18.8))
        assertEquals(listOf(18.7, 18.8), navigator.track.since(0).map { it.lat })
    }

    /** At its berth for forty minutes, after coming in on course 90. */
    private fun alongside() {
        chip.start(1_000)
        seen(BERTH_LAT, BERTH_LON - 0.0001, utc = UTC - 300_000)
        for (i in 0..8) seen(BERTH_LAT, BERTH_LON, speed = 0f, utc = UTC + i * 300_000L, after = 300)
        clock = UTC + 8 * 300_000L
    }

    private var clock = 0L

    /** By car into the town. */
    private fun taxi() = repeat(8) {
        clock += 20_000
        seen(BERTH_LAT, BERTH_LON - 0.004 - it * 0.002, speed = 11f, course = 270f, utc = clock, after = 20)
    }

    @Test
    fun `ashore, the ship stays at its berth and its track ends there`() {
        alongside()
        val saved = navigator.savedTime
        taxi()
        assertEquals(Mode.ASHORE, navigator.state.mode)
        assertEquals(BERTH_LON, navigator.ship!!.lon, 0.0002)
        assertTrue(navigator.state.me!!.lon < 10.04)
        assertEquals("the bow does not turn with the taxi", 90f, navigator.heading)
        assertTrue(navigator.rows(0).all { it.lon > 10.0499 })
        assertEquals("the page asks for the track again when this changes", navigator.rows(0).last().time, navigator.savedTime)
        assertTrue(navigator.savedTime!! >= saved!!)
    }

    @Test
    fun `on board after all, the ship has all positions again`() {
        alongside()
        taxi()
        val before = navigator.rows(0).size
        navigator.choose(Mode.ABOARD)
        seen(BERTH_LAT, 10.03, speed = 5f, course = 270f, utc = clock + 1_000)
        assertEquals(10.03, navigator.ship!!.lon, 0.002)
        assertTrue(navigator.rows(0).size > before)
        assertEquals(navigator.rows(0).last().time, navigator.savedTime)
        assertEquals(270f, navigator.heading!!, 1f)
    }

    @Test
    fun `knows after the app was closed that its owner is ashore`() {
        alongside()
        taxi()
        val next = Navigator(app, COAST)
        assertEquals(Mode.ASHORE, next.state.mode)
        assertEquals(News.WentAshore, next.state.open)
        assertEquals(navigator.ship, next.ship)
        assertEquals(navigator.savedTime, next.savedTime)
        assertEquals(90f, next.heading)
    }

    @Test
    fun `an answer counts, also when the app closes right after it`() {
        alongside()
        navigator.choose(Mode.ASHORE)
        assertEquals(Mode.ASHORE, Navigator(app, COAST).state.mode)
    }

    @Test
    fun `forgets after a day where its owner was`() {
        alongside()
        taxi()
        val gone = clock
        for (hour in 1..26) seen(BERTH_LAT, 10.0, speed = 0f, utc = gone + hour * 3_600_000L, after = 3_600)
        val oldest = navigator.track.readableDatabase.rawQuery("SELECT MIN(time) FROM fix WHERE who = 1", null).use { it.moveToFirst(); it.getLong(0) }
        assertEquals(gone + 2 * 3_600_000L, oldest)
        assertTrue("the ship's stay", navigator.rows(0).isNotEmpty())
    }

    @Test
    fun `a new ship has its own logbook, and the old one is kept`() {
        alongside()
        val old = navigator.rows(0).size
        ShadowSystemClock.advanceBy(Duration.ofSeconds(1))
        navigator.choose(Mode.LEFT)
        assertNull(navigator.ship)
        assertNull(navigator.heading)
        assertNull(navigator.savedTime)
        assertTrue(navigator.rows(0).isEmpty())
        val left = clock
        clock += 60 * 86_400_000L
        ShadowSystemClock.advanceBy(Duration.ofDays(60))
        navigator.choose(Mode.ABOARD)
        seen(BERTH_LAT, 10.09, speed = 0f, course = null, utc = clock + 1_000)
        assertEquals(listOf(10.09), navigator.rows(0).map { it.lon })
        assertNull("nobody knows yet where its bow points", navigator.heading)
        assertEquals(old + 1, navigator.track.since(0).size)
        assertEquals("the logbook can still read the way of the old one", old, navigator.rows(0, left).size)
        assertEquals("the same after the app was closed", 1, Navigator(app, COAST).rows(0).size)
    }

    @Test
    fun `the recorder's start tells whether anybody has looked meanwhile`() {
        for (watched in listOf(true, false)) {
            val navigator = Navigator(app, COAST)
            val chip = GpsChip(app, navigator).apply { start(1_000) }
            val start = UTC + if (watched) 0L else 900_000_000L
            navigator.choose(Mode.LEFT)
            navigator.choose(Mode.ABOARD)
            seen(BERTH_LAT, 10.12, utc = start)
            navigator.recordingSince = if (watched) SystemClock.elapsedRealtime() else null
            seen(BERTH_LAT, 10.12, utc = start + 1_000)
            // Ten hours later, in a place that is on no map.
            seen(0.15, 10.12, utc = start + 36_000_000, after = 36_000)
            assertEquals(if (watched) null else News.NotSure, navigator.state.open)
            chip.stop()
        }
    }

    @Test
    fun `says why there is no position`() {
        chip.start(1_000)
        assertEquals("searching", navigator.gps)
        shadowOf(manager).setProviderEnabled(LocationManager.GPS_PROVIDER, false)
        assertEquals("off", navigator.gps)
        shadowOf(app).denyPermissions(ACCESS_FINE_LOCATION)
        assertEquals("only an exact position is of use", "denied", navigator.gps)
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_LOCATION_GPS, false)
        assertEquals("missing", navigator.gps)
    }

    @Test
    fun `is searching again when positions stop coming`() {
        chip.start(1_000)
        seen(12.0, 65.0)
        ShadowSystemClock.advanceBy(Duration.ofSeconds(20))
        assertEquals("searching", navigator.gps)
    }

    @Test
    fun `starting without permission does nothing`() {
        shadowOf(app).denyPermissions(ACCESS_FINE_LOCATION)
        chip.start(1_000)
        assertEquals("denied", navigator.gps)
    }
}
