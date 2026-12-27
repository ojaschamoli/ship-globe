package app.shipglobe.alert

import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import app.shipglobe.navigator
import app.shipglobe.position.NoInternetTime
import app.shipglobe.position.RestartNotice
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
class AlertsTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val clock = shadowOf(app.getSystemService(AlarmManager::class.java))
    private val notices = app.getSystemService(NotificationManager::class.java)
    private val now get() = app.navigator.time.now()

    /** The clock on the wall is an hour off, and stands still in these tests. */
    @Before
    fun gps() = app.navigator.time.gps(System.currentTimeMillis() + 3_600_000, SystemClock.elapsedRealtime())

    private fun alerts(vararg minutes: Int) = JSONArray(minutes.map { JSONObject().put("at", now + it * 60_000L).put("until", now + it * 60_000L + 900_000).put("title", "Starlink train in $it").put("text", "45° up in the SW") })
    private val shown get() = shadowOf(notices).allNotifications.map { it.extras.getString(Notification.EXTRA_TITLE) }

    /** Minutes until the next alarm. */
    private val next get() = clock.peekNextScheduledAlarm()?.let { Math.round((it.triggerAtMs - SystemClock.elapsedRealtime()) / 60_000.0).toInt() }

    /** The device sleeps for so long, and Android wakes the app if it has asked for that. */
    private fun pass(minutes: Int) {
        ShadowSystemClock.advanceBy(Duration.ofMinutes(minutes.toLong()))
        val due = clock.peekNextScheduledAlarm()?.takeIf { it.triggerAtMs <= SystemClock.elapsedRealtime() } ?: return
        clock.fireAlarm(due)
        Alerts().onReceive(app, shadowOf(due.operation).savedIntent)
    }

    @Test
    fun `wakes the device for the next one, shows it, and waits for the one after`() {
        Alerts.set(app, alerts(30, 90))
        assertEquals(30, next)
        assertEquals("the sleeping device has to wake up", AlarmManager.ELAPSED_REALTIME_WAKEUP, clock.peekNextScheduledAlarm()!!.type)
        assertTrue("minutes late is too late", clock.peekNextScheduledAlarm()!!.isAllowWhileIdle)
        pass(30)
        assertEquals(listOf("Starlink train in 30"), shown)
        assertEquals(60, next)
        pass(60)
        assertEquals("Starlink train in 90", shown.last())
        assertNull(next)
    }

    @Test
    fun `new ones take the place of the old ones, and none turns it off`() {
        Alerts.set(app, alerts(30, 90))
        Alerts.set(app, alerts(45))
        assertEquals(45, next)
        Alerts.set(app, JSONArray())
        assertNull(next)
        pass(120)
        assertTrue(shown.isEmpty())
    }

    @Test
    fun `is set again after the device has started anew, without those that are over`() {
        Alerts.set(app, alerts(30, 90))
        ShadowSystemClock.advanceBy(Duration.ofMinutes(60))
        clock.scheduledAlarms.toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) }
        RestartNotice().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED))
        assertEquals(30, next)
        assertTrue(shown.isEmpty())
    }

    @Test
    fun `makes a sound, unlike the notices of the recorder, and a tap opens the app`() {
        Alerts.set(app, alerts(5))
        pass(5)
        val notice = shadowOf(notices).allNotifications.single()
        assertEquals(NotificationManager.IMPORTANCE_HIGH, notices.getNotificationChannel(notice.channelId).importance)
        assertEquals("app.shipglobe.MainActivity", shadowOf(notice.contentIntent).savedIntent.component!!.className)
    }
}
