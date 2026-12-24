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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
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

    private fun seen(afterSeconds: Long, lat: Double = 12.0, satellites: Int = 9) {
        ShadowSystemClock.advanceBy(Duration.ofSeconds(afterSeconds))
        navigator.sky(seen = 20, used = satellites)
        val location = Location(LocationManager.GPS_PROVIDER).apply {
            latitude = lat
            longitude = 65.0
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
        assertTrue(navigator.recording)
    }

    @Test
    fun `saves one position every five minutes`() {
        start()
        assertEquals(5 * 60_000L, asked.intervalMillis)
        assertEquals(LocationRequest.QUALITY_HIGH_ACCURACY, asked.quality)
        seen(20, lat = 12.0)
        seen(1, lat = 12.1)
        seen(300, lat = 12.2)
        assertEquals(listOf(12.0, 12.2), navigator.track.since(0).map { it.lat })
    }

    @Test
    fun `looks again at once when a position cannot be trusted yet`() {
        start()
        seen(20)
        // The first answer after a rest often comes before the count of satellites.
        seen(300, satellites = 0)
        assertEquals(1, navigator.track.since(0).size)
        assertEquals("asks every second for a while", 1_000L, asked.intervalMillis)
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
        assertFalse(navigator.recording)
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
