package app.shipglobe.position

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Looper
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import app.shipglobe.navigator
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

private const val UTC = 1_800_000_000_000L

@RunWith(RobolectricTestRunner::class)
class RecorderTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val gps = app.getSystemService(LocationManager::class.java)
    private val notices = app.getSystemService(NotificationManager::class.java)
    private val navigator = app.navigator
    private var service: ServiceController<Recorder>? = null

    @Before
    fun deviceWithGps() {
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_LOCATION_GPS, true)
        shadowOf(gps).setProviderEnabled(LocationManager.GPS_PROVIDER, true)
        shadowOf(app).grantPermissions(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION)
    }

    @After
    fun end() {
        service?.destroy()
    }

    private fun start() {
        Recorder.start(app)
        val intent = shadowOf(app).nextStartedService
        assertEquals(Recorder::class.java.name, intent.component!!.className)
        service = Robolectric.buildService(Recorder::class.java, intent).create().startCommand(0, 1)
    }

    private fun seen(afterSeconds: Long, lat: Double = 12.0, satellites: Int = 9, lon: Double = 65.0) {
        ShadowSystemClock.advanceBy(Duration.ofSeconds(afterSeconds))
        navigator.sky(seen = 20, used = satellites)
        val location = Location(LocationManager.GPS_PROVIDER).apply {
            latitude = lat
            longitude = lon
            accuracy = 5f
            speed = 6f
            bearing = 284f
            time = UTC + SystemClock.elapsedRealtime()
            elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
        }
        shadowOf(gps).simulateLocation(location)
        shadowOf(Looper.getMainLooper()).idle()
    }

    private val asked: LocationRequest get() = shadowOf(gps).getLocationRequests(LocationManager.GPS_PROVIDER).single()

    @Test
    fun `runs with a silent notification that gives nothing away`() {
        start()
        val running = shadowOf(service!!.get())
        val notice = running.lastForegroundNotification
        assertEquals("Recording the voyage", notice.extras.getString(Notification.EXTRA_TITLE))
        assertEquals("One position every 5 minutes", notice.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(NotificationManager.IMPORTANCE_LOW, notices.getNotificationChannel(notice.channelId).importance)
        assertEquals("Stop", notice.actions.single().title)
        assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION, service!!.get().foregroundServiceType)
        assertTrue(Recorder.wanted(app))
        assertNotNull(navigator.recordingSince)
    }

    @Test
    fun `saves one position every five minutes`() {
        start()
        assertEquals(5 * 60_000L, asked.intervalMillis)
        assertEquals(LocationRequest.QUALITY_HIGH_ACCURACY, asked.quality)
        seen(20, lat = 12.0)
        seen(1, lat = 12.0001)
        seen(300, lat = 12.02)
        assertEquals(listOf(12.0, 12.02), navigator.track.since(0).map { it.lat })
    }

    @Test
    fun `looks again at once when a position cannot be trusted yet`() {
        start()
        seen(20)
        // The first answer after a rest often comes before the count of satellites.
        seen(300, satellites = 0)
        assertEquals(1, navigator.track.since(0).size)
        assertEquals("asks every second for a while", 1_000L, asked.intervalMillis)
        navigator.sky(seen = 20, used = 3)
        assertEquals("whatever else it hears", 1_000L, asked.intervalMillis)
        seen(1)
        assertEquals(2, navigator.track.since(0).size)
        assertEquals("then rests again", 5 * 60_000L, asked.intervalMillis)
        seen(300, satellites = 0)
        ShadowSystemClock.advanceBy(Duration.ofSeconds(31))
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals("gives up after half a minute", 5 * 60_000L, asked.intervalMillis)
    }

    @Test
    fun `knows how long it has been there`() {
        start()
        seen(20)
        repeat(12) { seen(300) }
        val now = navigator.time.now()
        assertEquals(Cabin(tries = 12, found = 12, longestGapMin = 5), navigator.track.cabin(now - 61 * 60_000, now))
    }

    /** Far from the sea, where there is no map either. */
    private fun inland(afterSeconds: Long, lat: Double) = seen(afterSeconds, lat = lat, lon = 80.0)

    @Test
    fun `looks every twenty seconds while its owner may be leaving, but for ten minutes at most`() {
        start()
        repeat(8) { inland(300, lat = 23.0) }
        assertEquals(5 * 60_000L, asked.intervalMillis)
        inland(300, lat = 23.005)
        assertEquals(20_000L, asked.intervalMillis)
        repeat(20) { inland(20, lat = 23.005) }
        assertEquals(20_000L, asked.intervalMillis)
        // No more positions: they have gone into a building.
        ShadowSystemClock.advanceBy(Duration.ofMinutes(5))
        navigator.sky(seen = 3, used = 0)
        assertEquals(5 * 60_000L, asked.intervalMillis)
    }

    private val notice: Notification get() = shadowOf(notices).getNotification(1)

    @Test
    fun `pauses while its owner is ashore`() {
        start()
        seen(20)
        repeat(6) { seen(300) }
        navigator.choose(Mode.ASHORE)
        assertSays("Recording is paused", "It goes on when you're back on board")
        assertEquals("only to notice the way back", 10 * 60_000L, asked.intervalMillis)
        val saved = navigator.track.since(0).size
        repeat(12) { seen(600) }
        assertEquals(saved, navigator.track.since(0).size)
        navigator.choose(Mode.ABOARD)
        assertSays("Recording the voyage", "One position every 5 minutes")
        assertEquals(5 * 60_000L, asked.intervalMillis)
        repeat(6) { seen(300) }
        val now = navigator.time.now()
        val (tries, found) = navigator.track.cabin(now - 24 * 3_600_000, now)
        assertEquals("the hours ashore are no hours without GPS", 12, tries)
        assertEquals(12, found)
    }

    private fun assertSays(title: String, text: String) =
        assertEquals(title to text, notice.extras.run { getString(Notification.EXTRA_TITLE) to getString(Notification.EXTRA_TEXT) })

    @Test
    fun `waits while GPS looks fake`() {
        start()
        seen(20)
        seen(300, lat = 14.0)
        assertEquals("looks again at once", 1_000L, asked.intervalMillis)
        repeat(9) { seen(1, lat = 14.0) }
        assertSays("Recording the voyage", "One position every 5 minutes")
        seen(1, lat = 14.0)
        assertSays("GPS looks fake", "Recording goes on when it makes sense again")
        assertEquals(5 * 60_000L, asked.intervalMillis)
        repeat(3) { seen(300, lat = 14.0) }
        assertEquals(1, navigator.track.since(0).size)
        seen(300)
        seen(300)
        assertSays("Recording the voyage", "One position every 5 minutes")
        assertEquals(2, navigator.track.since(0).size)
    }

    @Test
    fun `starts again while GPS looks fake`() {
        start()
        seen(20)
        seen(300, lat = 14.0)
        repeat(10) { seen(1, lat = 14.0) }
        service!!.destroy()
        start()
        val first = shadowOf(service!!.get()).lastForegroundNotification
        assertEquals("GPS looks fake", first.extras.getString(Notification.EXTRA_TITLE))
        navigator.choose(Mode.ASHORE)
        assertSays("Recording is paused", "It goes on when you're back on board")
    }

    @Test
    fun `goes on as paused when Android has restarted it while its owner is ashore`() {
        navigator.located(place(12.0, 65.0, minute = 0))
        navigator.choose(Mode.ASHORE)
        start()
        assertEquals("Recording is paused", shadowOf(service!!.get()).lastForegroundNotification.extras.getString(Notification.EXTRA_TITLE))
        assertEquals(10 * 60_000L, asked.intervalMillis)
        repeat(3) { seen(600) }
        val now = navigator.time.now()
        assertEquals(0, navigator.track.cabin(now - 24 * 3_600_000, now).tries)
    }

    @Test
    fun `stops when told to`() {
        start()
        val stop = shadowOf(shadowOf(service!!.get()).lastForegroundNotification.actions.single().actionIntent)
        val intent = stop.savedIntent
        service!!.withIntent(intent).startCommand(0, 2)
        assertFalse(Recorder.wanted(app))
        assertTrue(shadowOf(service!!.get()).isStoppedBySelf)
        service!!.destroy()
        service = null
        assertTrue(shadowOf(gps).getLocationRequests(LocationManager.GPS_PROVIDER).isEmpty())
        assertNull(navigator.recordingSince)
    }

    @Test
    fun `offers to go on after the device or the app has started again`() {
        for (reason in listOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)) {
            Recorder.remember(app, wanted = true)
            RestartNotice().onReceive(app, Intent(reason))
            val notice = shadowOf(notices).allNotifications.single()
            assertEquals("Recording has stopped", notice.extras.getString(Notification.EXTRA_TITLE))
            assertEquals("Tap here to go on recording the voyage", notice.extras.getString(Notification.EXTRA_TEXT))
            assertEquals("app.shipglobe.MainActivity", shadowOf(notice.contentIntent).savedIntent.component!!.className)
            notices.cancelAll()
        }
    }

    @Test
    fun `says nothing after a restart when the owner was not recording`() {
        Recorder.remember(app, wanted = false)
        RestartNotice().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED))
        assertTrue(shadowOf(notices).allNotifications.isEmpty())
    }

    @Test
    fun `without permission it does not start, and says so`() {
        shadowOf(app).denyPermissions(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION)
        assertFalse(Recorder.start(app))
        assertNull(shadowOf(app).nextStartedService)
        assertFalse(Recorder.wanted(app))
    }
}
