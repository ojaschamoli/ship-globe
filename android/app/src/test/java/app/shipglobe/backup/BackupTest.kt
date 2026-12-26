package app.shipglobe.backup

import android.app.Application
import android.os.SystemClock
import androidx.test.core.app.ApplicationProvider
import app.shipglobe.position.ANCHORAGE_LON
import app.shipglobe.position.BERTH_LAT
import app.shipglobe.position.BERTH_LON
import app.shipglobe.position.COAST
import app.shipglobe.position.Extent
import app.shipglobe.position.Fix
import app.shipglobe.position.Mode
import app.shipglobe.position.Navigator
import app.shipglobe.position.NoInternetTime
import app.shipglobe.position.Source
import app.shipglobe.position.Track
import app.shipglobe.position.Who
import app.shipglobe.position.place
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

private const val MINUTE = 60_000L
private const val START = 1_800_000_000_000L

@RunWith(RobolectricTestRunner::class)
class BackupTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val track = Track(app)
    private val log = JSONObject().put("mode", "ABOARD").put("joined", START)

    private fun at(minutes: Int) = Fix(START + minutes * MINUTE, 12.0 + minutes / 1e5, 65.0 - minutes / 1e4, 5f, 6.4f, 284f, Source.GPS)

    private fun file(backup: Backup) = ByteArrayOutputStream().also(backup::write).toByteArray()

    private fun gzip(text: String) = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(text.toByteArray()) } }.toByteArray()

    private fun flawOf(bytes: ByteArray) = assertThrows(FlawedFile::class.java) { readBackup(bytes.inputStream()) }.flaw

    @Test
    fun `everything comes back as it was`() {
        val fixes = listOf(
            Fix(START, -8.7, 179.99999999999997, 200f, null, null, Source.TYPED),
            Fix(START + 1, 12.123456789012345, -65.0, 4.2f, 6.4819946f, 359.9f, Source.GPS),
            Fix(START + 2, 0.0, 1.0E-7, Float.MAX_VALUE, 0f, null, Source.GPS),
        )
        val page = "{\"settings\":{\"ship\":\"Example Star \u2693 \u00d8\"},\n\"log\":\"a, b\"}"
        val back = readBackup(file(Backup(START + 3, log, page, fixes)).inputStream())
        assertEquals(START + 3, back.made)
        assertEquals(log.toString(), back.log.toString())
        assertEquals(page, back.page)
        assertEquals(fixes, back.track)
        assertEquals(emptyList<Fix>(), readBackup(file(Backup(START, log, "", emptyList())).inputStream()).track)
    }

    @Test
    fun `a year of positions is saved and restored in a few seconds`() {
        val year = List(365 * 288) { at(it * 5) }
        track.bring(year)
        track.exchange()
        val from = System.nanoTime()
        val bytes = file(Backup(START, log, "", track.since(0)))
        track.bring(readBackup(bytes.inputStream()).track)
        track.exchange()
        val seconds = (System.nanoTime() - from) / 1e9
        assertEquals(year, track.since(0))
        assertTrue("took $seconds s", seconds < 5)
        assertTrue("has ${bytes.size} bytes", bytes.size < 5_000_000)
    }

    @Test
    fun `a file that was cut off or damaged is refused`() {
        val bytes = file(Backup(START, log, "{}", List(2_000) { at(it) }))
        for (length in listOf(0, 1, 9, 10, 30, 100, bytes.size / 2, bytes.size - 9, bytes.size - 8, bytes.size - 1)) {
            assertEquals("cut off after $length bytes", Flaw.BROKEN, flawOf(bytes.copyOf(length)))
        }
        for (position in listOf(bytes.size / 3, bytes.size / 2, bytes.size - 6)) {
            val damaged = bytes.clone().also { it[position] = (it[position] + 1).toByte() }
            assertEquals("damaged at $position", Flaw.BROKEN, flawOf(damaged))
        }
        // The right check at its end, but fewer positions than it promises.
        val short = String(GZIPInputStream(bytes.inputStream()).readBytes()).trimEnd().substringBeforeLast('\n') + "\n"
        assertEquals(Flaw.BROKEN, flawOf(gzip(short)))
    }

    @Test
    fun `another kind of file is refused`() {
        for (other in listOf("hello".toByteArray(), ByteArray(5_000) { it.toByte() }, gzip(""), gzip("hello"), gzip("ship-globe\n{}"), gzip("x".repeat(100_000)))) {
            assertEquals(Flaw.FOREIGN, flawOf(other))
        }
    }

    @Test
    fun `a file of a newer version is refused, whatever it holds`() {
        assertEquals(Flaw.NEWER, flawOf(gzip("ship-globe backup 2\nsomething that nobody knows yet")))
        assertEquals(Flaw.NEWER, flawOf(gzip("ship-globe backup 10\n")))
        assertEquals(Flaw.BROKEN, flawOf(gzip("ship-globe backup one\n")))
    }

    @Test
    fun `positions from a file wait beside the others until they are wanted`() {
        track.add(at(0), Who.SHIP)
        track.add(at(5), Who.ME)
        assertEquals(Extent(1, at(0).time, at(0).time), track.extent())
        track.bring(listOf(at(100), at(105)))
        assertEquals(listOf(at(0)), track.since(0))
        // Another file is opened instead.
        track.bring(listOf(at(200), at(205), at(210)))
        assertEquals(listOf(at(0)), track.since(0))
        track.exchange()
        assertEquals(listOf(at(200), at(205), at(210)), track.since(0))
        assertEquals(Extent(3, at(200).time, at(210).time), track.extent())
        track.reassign(0, Who.SHIP)
        assertEquals(3, track.since(0).size)
        // From here on it goes on as before.
        track.add(at(215), Who.SHIP)
        track.add(at(215).copy(lat = 1.0), Who.SHIP)
        assertEquals(at(215).copy(lat = 1.0), Track(app).last())
        track.bring(emptyList())
        track.exchange()
        assertEquals(Extent(0, null, null), track.extent())
    }

    /** What the app knows, as it goes into a file and comes out of it. */
    private fun packed(navigator: Navigator) = readBackup(file(Backup(START, navigator.forBackup(), "", navigator.track.since(0))).inputStream())

    private fun restored(navigator: Navigator, backup: Backup) {
        navigator.track.bring(backup.track)
        navigator.restore(backup.log)
    }

    /** Leaves no position behind for the next device. */
    private fun nextDevice(): Navigator {
        app.getSharedPreferences("ship", 0).edit().clear().commit()
        track.bring(emptyList())
        track.exchange()
        return Navigator(app, COAST)
    }

    private fun sail(navigator: Navigator, lat: Double, lon: Double, minute: Int, speed: Float = 6f) =
        navigator.located(place(lat, lon, minute).apply { this.speed = speed; bearing = 90f })

    @Test
    fun `the next device knows the ship, its bow and its track, also after a restart`() {
        val first = nextDevice()
        for (i in 0..5) sail(first, 0.05, 10.3 + i * 0.02, i * 5)
        val backup = packed(first)
        val second = nextDevice()
        assertNull(second.ship)
        sail(second, 3.0, 12.0, 26)
        restored(second, backup)
        for (navigator in listOf(second, Navigator(app, COAST))) {
            assertEquals(first.ship, navigator.ship)
            assertEquals(90f, navigator.heading)
            assertEquals(START + 25 * MINUTE, navigator.savedTime)
            assertEquals(6, navigator.rows(0).size)
        }
        // The next position is saved at once and belongs to the ship.
        sail(second, 0.05, 10.45, 40)
        assertEquals(Mode.ABOARD, second.state.mode)
        assertEquals(START + 40 * MINUTE, second.savedTime)
        assertEquals(7, second.rows(0).size)
    }

    @Test
    fun `where the owner went ashore stays on the old device`() {
        val first = nextDevice()
        for (i in 0..12) first.located(place(BERTH_LAT, BERTH_LON, i * 5))
        first.choose(Mode.ASHORE)
        for (i in 13..20) first.located(place(0.0345, 9.9321, i * 5))
        assertEquals(Mode.ASHORE, first.state.mode)
        val backup = packed(first)
        val text = backup.log.toString() + backup.track
        assertFalse(text, "9.93" in text)
        assertFalse(text, "0.0345" in text)

        // The next device comes along with the owner, from the town to the ship.
        val second = nextDevice()
        restored(second, backup)
        assertEquals(Mode.ASHORE, second.state.mode)
        assertEquals(BERTH_LON, second.ship!!.lon, 1e-6)
        for (i in 21..24) second.located(place(0.0345, 9.9321, i * 5))
        assertNotEquals(null, second.state.me)
        assertEquals(BERTH_LON, second.ship!!.lon, 1e-6)
        for (i in 25..29) second.located(place(BERTH_LAT, BERTH_LON, i * 5))
        assertEquals(Mode.ABOARD, second.state.mode)
    }

    @Test
    fun `a file from between two ships brings no ship`() {
        val first = nextDevice()
        for (i in 0..5) sail(first, 0.05, 10.3 + i * 0.02, i * 5)
        SystemClock.sleep(1_000)
        first.choose(Mode.LEFT)
        val joined = first.state.joined
        sail(first, 0.0345, 9.9321, 60)
        val backup = packed(first)
        val second = nextDevice()
        restored(second, backup)
        assertEquals(Mode.LEFT, second.state.mode)
        assertEquals(joined, second.state.joined)
        assertNull(second.ship)
        assertNull(second.state.me)
        assertEquals(0, second.rows(0).size)
        assertEquals(6, second.rows(0, Long.MAX_VALUE).size)
    }

    @Test
    fun `days later and far from the anchorage, the ship stays where the file has it`() {
        val first = nextDevice()
        for (i in 0..12) first.located(place(BERTH_LAT, ANCHORAGE_LON, i * 5))
        val backup = packed(first)
        val second = nextDevice()
        restored(second, backup)
        assertNull(second.state.open)
        assertEquals(ANCHORAGE_LON, second.ship!!.lon, 1e-6)
        // Days later it is switched on far from there, in the town.
        for (i in 0..6) second.located(place(0.0345, 9.9321, 5_000 + i * 5))
        assertEquals(ANCHORAGE_LON, second.ship!!.lon, 1e-6)
    }
}
