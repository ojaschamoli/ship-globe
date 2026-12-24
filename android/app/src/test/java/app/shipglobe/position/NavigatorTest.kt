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
    private val navigator = Navigator(app)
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
    fun `a typed position counts until GPS has a newer one`() {
        val typed = Fix(UTC, 18.7, 65.2, 200f, null, null, Source.TYPED)
        navigator.typed(typed)
        assertEquals(typed, navigator.ship)
        chip.start(1_000)
        seen(18.8, 65.3, utc = UTC + 5_000)
        assertEquals(Source.GPS, navigator.ship!!.source)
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
