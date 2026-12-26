package app.shipglobe.position

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import app.shipglobe.navigator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class LogNoticeTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val notices = app.getSystemService(NotificationManager::class.java)

    private val shown get() = shadowOf(notices).allNotifications.singleOrNull()
    private val Notification.title get() = extras.getString(Notification.EXTRA_TITLE)
    private val Notification.buttons get() = actions.orEmpty().map { it.title.toString() }

    private fun Notification.tap(button: String) = LogNotice().onReceive(app, shadowOf(actions.single { it.title == button }.actionIntent).savedIntent)

    @Test
    fun `says what the log has decided, and offers the other answer`() {
        val words = mapOf(
            News.WentAshore to ("You've gone ashore" to listOf("I'm on board")),
            News.Sailed to ("The ship has sailed with you" to listOf("I'm ashore")),
            News.NotSure to ("Are you still on board?" to listOf("On board", "Ashore")),
            News.StillAway to ("Have you left this ship?" to emptyList()),
        )
        for ((news, expected) in words) {
            LogNotice.show(app, news)
            assertEquals(expected, shown!!.title to shown!!.buttons)
            assertEquals("a tap opens the app", "app.shipglobe.MainActivity", shadowOf(shown!!.contentIntent).savedIntent.component!!.className)
        }
        LogNotice.show(app, null)
        assertNull(shown)
    }

    @Test
    fun `makes no sound`() {
        LogNotice.show(app, News.NotSure)
        assertEquals(NotificationManager.IMPORTANCE_LOW, notices.getNotificationChannel(shown!!.channelId).importance)
    }

    /** Seven kilometres from the ship, in a place that is on no map. */
    private fun away(): Navigator {
        for (minute in 0..40 step 5) app.navigator.located(place(23.0, 80.0, minute))
        assertNull(shown)
        for (minute in 45..75 step 5) app.navigator.located(place(23.0 + (minute - 40) / 500.0, 80.0, minute))
        assertEquals("Are you still on board?", shown!!.title)
        return app.navigator
    }

    @Test
    fun `on board is one tap`() {
        val navigator = away()
        shown!!.tap("On board")
        assertEquals(Mode.ABOARD, navigator.state.mode)
        assertNull(navigator.state.open)
        assertEquals(23.07, navigator.ship!!.lat, 0.001)
        assertNull(shown)
    }

    @Test
    fun `ashore is one tap, and so is the way back`() {
        val navigator = away()
        shown!!.tap("Ashore")
        assertEquals(Mode.ASHORE, navigator.state.mode)
        assertEquals(23.0, navigator.ship!!.lat, 0.001)
        assertNull(shown)
        LogNotice.show(app, News.WentAshore)
        shown!!.tap("I'm on board")
        assertEquals(Mode.ABOARD, navigator.state.mode)
    }

    @Test
    fun `a late tap on an answer that no longer matters does nothing`() {
        LogNotice.show(app, News.Sailed)
        val late = shown!!
        late.tap("I'm ashore")
        assertEquals(Mode.ABOARD, app.navigator.state.mode)
        assertNotNull(late)
        assertTrue(app.navigator.state.open == null)
    }
}
