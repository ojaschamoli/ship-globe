package app.shipglobe.backup

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageInfo
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import android.webkit.WebView
import androidx.test.core.app.ApplicationProvider
import app.shipglobe.navigator
import app.shipglobe.position.Fix
import app.shipglobe.position.NoInternetTime
import app.shipglobe.position.Source
import app.shipglobe.position.Who
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeActivity
import com.getcapacitor.CapConfig
import com.getcapacitor.JSObject
import com.getcapacitor.MessageHandler
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginResult
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowWebView
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit.MILLISECONDS

private const val START = 1_800_000_000_000L
private const val DAY = 24 * 3_600_000L

/** The shell of the app with this plugin only. The pretended Android has no service workers. */
class Shell : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        config = CapConfig.Builder(this).setResolveServiceWorkerRequests(false).create()
        registerPlugin(BackupPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}

/** The app behind the picker. It hears what is to be deleted. */
class Shelf : ContentProvider() {
    override fun call(authority: String, method: String, arg: String?, extras: Bundle?): Bundle? {
        deleted += method
        return null
    }

    override fun onCreate() = true
    override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, order: String?): Cursor? = null
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0

    companion object {
        val deleted = mutableListOf<String>()
    }
}

/** The whole way of a call: from the page through Android's picker, whose answer is made up, and back. */
@RunWith(RobolectricTestRunner::class)
class BackupPluginTest {
    @get:Rule
    val noInternetTime = NoInternetTime()

    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val controller by lazy {
        shadowOf(app.packageManager).addActivityIfNotPresent(ComponentName(app, Shell::class.java))
        ShadowWebView.setCurrentWebViewPackage(PackageInfo().apply { packageName = "com.google.android.webview"; versionName = "140.0" })
        Robolectric.buildActivity(Shell::class.java).setup()
    }
    private val activity = controller.get()
    private val bridge: Bridge = activity.bridge
    private val track = app.navigator.track
    private val chosen = Uri.parse("content://made.up/document/7")

    /** Answers to the page: what it resolves with, or the code of an error. */
    private val answers = LinkedBlockingQueue<Pair<JSONObject?, String?>>()
    private val page = object : MessageHandler(bridge, WebView(activity)) {
        override fun sendResponseMessage(call: PluginCall, success: PluginResult?, error: PluginResult?) {
            val refused = error?.let { JSONObject(it.toString()).getString("code") }
            answers.add(success?.let { JSONObject(it.toString()) } to refused)
        }
    }

    private fun now(utc: Long) = app.navigator.time.gps(utc, SystemClock.elapsedRealtime())

    @Before
    fun prepare() {
        now(START + 2 * DAY)
        Shelf.deleted.clear()
        Robolectric.buildContentProvider(Shelf::class.java).create("made.up")
    }

    @After
    fun close() {
        controller.pause().stop().destroy()
    }

    private fun at(minutes: Int) = Fix(START + minutes * 60_000L, 12.0, 65.0 - minutes / 1000.0, 5f, 6f, 284f, Source.GPS)

    private fun call(method: String, data: JSObject = JSObject(), id: String = method) =
        bridge.callPluginMethod("Backup", method, PluginCall(page, "Backup", id, method, data))

    private fun <T : Any> soon(what: () -> T?): T {
        repeat(200) {
            shadowOf(Looper.getMainLooper()).idle()
            what()?.let { return it }
            Thread.sleep(20)
        }
        throw AssertionError("nothing came")
    }

    private fun answer() = soon { answers.poll(1, MILLISECONDS) }

    /** The owner sees the picker, and chooses a file or goes back. */
    private fun pick(uri: Uri?): Intent {
        val asked = soon { shadowOf(activity).nextStartedActivityForResult }
        val result = if (uri == null) Activity.RESULT_CANCELED else Activity.RESULT_OK
        shadowOf(activity).receiveResult(asked.intent, result, uri?.let { Intent().setData(it) })
        return asked.intent
    }

    private fun save(page: String): ByteArray {
        val out = ByteArrayOutputStream()
        shadowOf(app.contentResolver).registerOutputStream(chosen, out)
        call("choose")
        val intent = pick(chosen)
        assertEquals(true, answer().first!!.getBoolean("chosen"))
        call("write", JSObject().put("page", page))
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
        assertEquals("ship-globe-2027-01-17.backup", intent.getStringExtra(Intent.EXTRA_TITLE))
        assertEquals("application/octet-stream", intent.type)
        assertEquals(track.since(0).size, answer().first!!.getInt("rows"))
        return out.toByteArray()
    }

    private fun open(bytes: ByteArray): Pair<JSONObject?, String?> {
        shadowOf(app.contentResolver).registerInputStream(chosen, bytes.inputStream())
        call("open")
        assertEquals("*/*", pick(chosen).type)
        return answer()
    }

    private fun held(): JSONObject {
        call("held")
        return answer().first!!
    }

    @Test
    fun `a file goes out, comes back, and the restore can be taken back`() {
        for (i in 0..3) track.add(at(i), Who.SHIP)
        val bytes = save("the first page")
        track.add(at(9), Who.SHIP)
        assertEquals(false, held().getBoolean("replaced"))

        val found = open(bytes).first!!
        assertEquals("the first page", found.getString("page"))
        assertEquals(START + 2 * DAY, found.getLong("made"))
        assertEquals(4, found.getInt("rows"))
        assertEquals(at(0).time, found.getLong("first"))
        assertEquals(at(3).time, found.getLong("last"))
        // So far the owner has only looked.
        assertEquals(5, held().getInt("rows"))

        call("restore", JSObject().put("page", "the second page"))
        assertEquals(null to null, answer())
        assertEquals(List(4) { at(it) }, track.since(0))
        assertEquals(true, held().getBoolean("replaced"))

        call("reopen")
        val before = answer().first!!
        assertEquals("the second page", before.getString("page"))
        assertEquals(5, before.getInt("rows"))
        call("restore", JSObject().put("page", "the first page"))
        assertEquals(null to null, answer())
        assertEquals(List(4) { at(it) } + at(9), track.since(0))

        // After a week it is too late.
        now(START + 8 * DAY)
        assertEquals(true, held().getBoolean("replaced"))
        now(START + 10 * DAY)
        assertEquals(false, held().getBoolean("replaced"))
        call("reopen")
        assertEquals("lost", answer().second)
    }

    @Test
    fun `going back in the picker changes nothing`() {
        track.add(at(0), Who.SHIP)
        call("choose")
        pick(null)
        assertEquals(null to null, answer())
        call("write", JSObject().put("page", ""))
        assertEquals(null to "lost", answer())
        call("open")
        pick(null)
        assertEquals(null to null, answer())
        call("restore", JSObject().put("page", ""))
        assertEquals(null to "lost", answer())
        assertEquals(listOf(at(0)), track.since(0))
        val held = held()
        assertEquals(1 to false, held.getInt("rows") to held.getBoolean("replaced"))
    }

    @Test
    fun `every fault has its own answer and changes nothing`() {
        track.add(at(0), Who.SHIP)
        val bytes = save("")
        assertEquals("foreign", open("a photo".toByteArray()).second)
        assertEquals("broken", open(bytes.copyOf(bytes.size - 3)).second)
        // Whole, but nobody could go on from there.
        val strange = app.navigator.forBackup().put("mode", "FLYING")
        for (log in listOf(JSONObject(), strange)) {
            val useless = ByteArrayOutputStream().also(Backup(START, log, "", listOf(at(1)))::write)
            assertEquals("broken", open(useless.toByteArray()).second)
        }
        call("restore", JSObject().put("page", ""))
        assertEquals("lost", answer().second)
        // Nothing to open there, and no room to save.
        call("open")
        pick(Uri.parse("content://made.up/document/gone"))
        assertEquals("lost", answer().second)
        shadowOf(app.contentResolver).registerOutputStream(chosen, object : OutputStream() {
            override fun write(b: Int) = throw IOException("No space left on device")
        })
        assertEquals(emptyList<String>(), Shelf.deleted)
        call("choose")
        pick(chosen)
        answer()
        call("write", JSObject().put("page", ""))
        assertEquals("lost", answer().second)
        // Half a backup is worse than none.
        assertEquals(listOf("android:deleteDocument"), Shelf.deleted)
        assertEquals(listOf(at(0)), track.since(0))
    }

    @Test
    fun `when Android has started the page again meanwhile, no empty file stays behind`() {
        call("choose", id = PluginCall.CALLBACK_ID_DANGLING)
        pick(chosen)
        soon { Shelf.deleted.firstOrNull() }
        call("write", JSObject().put("page", ""))
        assertEquals("lost", answer().second)
    }

    @Test
    fun `an empty device says so`() {
        val held = held()
        assertEquals(0, held.getInt("rows"))
        assertTrue(held.isNull("first") && held.isNull("last"))
    }
}
