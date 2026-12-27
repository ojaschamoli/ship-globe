package app.shipglobe.saver

import android.app.Activity
import android.app.AlarmManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.net.Uri
import android.os.Looper
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceRequest
import android.webkit.WebView
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker.Result
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.TestListenableWorkerBuilder
import androidx.work.testing.WorkManagerTestInitHelper
import app.shipglobe.navigator
import app.shipglobe.position.Fix
import app.shipglobe.position.NoInternetTime
import app.shipglobe.position.Source
import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowNetworkCapabilities
import java.lang.reflect.Proxy
import java.net.InetSocketAddress
import java.util.concurrent.TimeUnit.MINUTES
import java.util.concurrent.TimeUnit.SECONDS

/** The simulated Android has no web view behind this class. */
@Implements(ServiceWorkerController::class)
class WorkerFiles {
    @get:Rule
    val noInternetTime = NoInternetTime()

    companion object {
        var client: ServiceWorkerClient? = null

        @JvmStatic
        @Implementation
        @Suppress("DEPRECATION")
        fun getInstance() = object : ServiceWorkerController() {
            override fun getServiceWorkerWebSettings() = throw NotImplementedError()

            override fun setServiceWorkerClient(new: ServiceWorkerClient?) {
                client = new
            }
        }
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [WorkerFiles::class])
class SaveJobTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val main = shadowOf(Looper.getMainLooper())
    private val opened = mutableListOf<WebView>()

    @Before
    fun start() {
        // On a device this watches from the start whether the app is on the screen.
        ProcessLifecycleOwner::class.java.methods.first { it.name.startsWith("init") }.invoke(null, context)
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        SaveJob.newWebView = { WebView(it).also(opened::add) }
        network(TRANSPORT_WIFI, metered = false)
        context.navigator.typed(Fix(System.currentTimeMillis(), 18.7, 65.2, 5f, 6.5f, 284f, Source.TYPED))
        SaveJob.plan(context, "normal")
    }

    private fun network(transport: Int, metered: Boolean) {
        val networks = context.getSystemService(ConnectivityManager::class.java)
        val what: NetworkCapabilities = ShadowNetworkCapabilities.newInstance()
        shadowOf(what).addTransportType(transport)
        if (metered) shadowOf(what).removeCapability(NET_CAPABILITY_NOT_METERED) else shadowOf(what).addCapability(NET_CAPABILITY_NOT_METERED)
        shadowOf(networks).setNetworkCapabilities(networks.activeNetwork, what)
    }

    private fun run(attempt: Int = 0, again: Boolean = false): Deferred<Result> {
        opened.clear()
        val job = TestListenableWorkerBuilder<SaveJob>(context).setRunAttemptCount(attempt).setInputData(SaveJob.order(again)).build()
        val result = CoroutineScope(Dispatchers.Default).async { job.doWork() }
        settle { opened.any { shadowOf(it).lastLoadedUrl != null } || result.isCompleted }
        return result
    }

    private fun settle(done: () -> Boolean) {
        val end = System.nanoTime() + 5_000_000_000
        while (!done() && System.nanoTime() < end) {
            main.idle()
            Thread.sleep(2)
        }
        main.idle()
    }

    private fun Deferred<Result>.end(): Result {
        settle { isCompleted }
        return getCompleted()
    }

    private val page get() = opened.single()
    private val host get() = shadowOf(page).getJavascriptInterface("host") as HiddenPage.Host
    private val last get() = SaveJob.last(context)
    private fun trouble(run: JSONObject?) = run!!.opt("trouble").takeUnless { it == JSONObject.NULL }

    @Test
    fun `opens the page without a screen, and tells it the ship and how much to save`() {
        SaveJob.plan(context, "low")
        val result = run()
        assertEquals("https://localhost/saver.html", shadowOf(page).lastLoadedUrl)
        assertTrue(page.settings.javaScriptEnabled && page.settings.domStorageEnabled)
        val order = JSONObject(host.order())
        assertEquals("low", order.getString("level"))
        assertFalse(order.getBoolean("again"))
        assertEquals(18.7, order.getJSONObject("status").getJSONObject("ship").getDouble("lat"), 1e-9)

        assertEquals("running", trouble(last))
        main.idleFor(94, SECONDS)
        host.done("""{"trouble":null,"bytes":24300000}""")
        assertEquals(Result.success(), result.end())
        assertTrue(shadowOf(page).wasDestroyCalled())
        assertNull(trouble(last))
        assertEquals(24_300_000, last!!.getLong("bytes"))
        assertEquals(94.0, last!!.getDouble("seconds"), 2.0)
        assertEquals(context.navigator.time.now().toDouble(), last!!.getDouble("at"), 1000.0)
    }

    @Test
    fun `sets the alerts that the page has worked out, before the long saving has ended`() {
        val alarms = shadowOf(context.getSystemService(AlarmManager::class.java))
        val at = context.navigator.time.now() + 3_600_000
        val result = run()
        host.alerts("[{at:$at,until:${at + 900_000},title:'Starlink train',text:'High'}]")
        assertEquals(1, alarms.scheduledAlarms.size)
        host.alerts("[]")
        assertEquals(0, alarms.scheduledAlarms.size)
        host.done("""{"trouble":null,"bytes":0}""")
        result.end()
    }

    @Test
    fun `gets the list of satellites for the page, which may not read it itself`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        for ((path, status) in listOf("/list" to 200, "/no" to 403)) server.createContext(path) {
            it.sendResponseHeaders(status, 0)
            it.responseBody.use { out -> out.write("$status 41° N".toByteArray()) }
        }
        server.start()
        val site = "http://127.0.0.1:${server.address.port}"
        val result = run()
        fun get(path: String) = JSONObject(host.get(site + path)).run { getInt("status") to getString("text") }
        assertEquals(200 to "200 41° N", get("/list"))
        assertEquals(403, get("/no").first)
        server.stop(0)
        assertEquals("nobody answers any more", 0, get("/list").first)
        host.done("""{"trouble":null,"bytes":0}""")
        result.end()
    }

    @Test
    fun `does nothing over a SIM card, nor over the hotspot of a phone`() {
        for ((transport, metered) in listOf(TRANSPORT_CELLULAR to true, TRANSPORT_CELLULAR to false, TRANSPORT_WIFI to true)) {
            network(transport, metered)
            assertFalse(context.onWifi)
            assertEquals(Result.success(), run().end())
        }
        assertTrue(opened.isEmpty())
        assertNull(last)
        network(TRANSPORT_WIFI, metered = false)
        assertTrue(context.onWifi)
    }

    @Test
    fun `leaves it to the open app, and looks again later`() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup()
        assertEquals(Result.retry(), run().end())
        assertTrue(opened.isEmpty())
        activity.pause().stop()
        main.idleFor(2, SECONDS)
        val result = run()
        host.done("""{"trouble":null,"bytes":0}""")
        assertEquals(Result.success(), result.end())
    }

    @Test
    fun `runs every six hours until the owner chooses to save by hand`() {
        val state = { WorkManager.getInstance(context).getWorkInfosForUniqueWork("save the forecast").get().map { it.state } }
        assertEquals(listOf(WorkInfo.State.ENQUEUED), state())
        SaveJob.plan(context, "low")
        assertEquals(listOf(WorkInfo.State.ENQUEUED), state())
        SaveJob.plan(context, "asked")
        assertEquals(listOf(WorkInfo.State.CANCELLED), state())
        SaveJob.plan(context, "normal")
        assertEquals(WorkInfo.State.ENQUEUED, state().last())
    }

    @Test
    fun `the owner can test it, also when nothing is saved by itself`() {
        SaveJob.plan(context, "asked")
        SaveJob.test(context)
        assertEquals(1, WorkManager.getInstance(context).getWorkInfosForUniqueWork("test saving").get().size)
        val result = run(again = true)
        val order = JSONObject(host.order())
        assertTrue(order.getBoolean("again"))
        assertEquals("normal", order.getString("level"))
        host.done("""{"trouble":null,"bytes":0}""")
        result.end()
    }

    @Test
    fun `a hidden page that crashes ends the job as failed and does not take the app down`() {
        val result = run()
        val detail = object : RenderProcessGoneDetail() {
            override fun didCrash() = true
            override fun rendererPriorityAtExit() = 0
        }
        assertTrue(shadowOf(page).webViewClient.onRenderProcessGone(page, detail))
        assertEquals(Result.failure(), result.end())
        assertTrue(shadowOf(page).wasDestroyCalled())
        assertEquals("stopped", trouble(last))
    }

    @Test
    fun `stops after nine minutes and goes on another time`() {
        val result = run()
        main.idleFor(8, MINUTES)
        assertFalse(result.isCompleted)
        main.idleFor(61, SECONDS)
        assertEquals(Result.retry(), result.end())
        assertTrue(shadowOf(page).wasDestroyCalled())
        assertEquals("too slow", trouble(last))
    }

    @Test
    fun `after a lost connection it tries again, but not for ever`() {
        for ((attempt, next) in listOf(0 to Result.retry(), 2 to Result.retry(), 3 to Result.failure())) {
            val result = run(attempt)
            host.done("""{"trouble":"cut off","bytes":1200}""")
            assertEquals(next, result.end())
            assertEquals("cut off", trouble(last))
        }
    }

    @Test
    fun `knows afterwards that Android has stopped it half way`() {
        val result = run()
        result.cancel()
        settle { shadowOf(page).wasDestroyCalled() }
        assertTrue(shadowOf(page).wasDestroyCalled())
        assertEquals("stopped", trouble(last))
    }

    @Test
    fun `a device without a working web view is a failed run, not a crash`() {
        SaveJob.newWebView = { throw IllegalStateException("The web view is being updated") }
        assertEquals(Result.retry(), run().end())
        assertEquals("The web view is being updated", trouble(last))
    }

    @Test
    fun `gives the page the files of the app, and lets it ask the weather server itself`() {
        val result = run()
        val client = shadowOf(page).webViewClient
        assertNotNull(client.shouldInterceptRequest(page, request("https://localhost/assets/x.js")))
        assertNull(client.shouldInterceptRequest(page, request("https://openmeteo.s3.amazonaws.com/data_spatial/x.om")))
        assertNotNull(WorkerFiles.client!!.shouldInterceptRequest(request("https://localhost/assets/x.wasm")))
        assertNull(WorkerFiles.client!!.shouldInterceptRequest(request("https://openmeteo.s3.amazonaws.com/data_spatial/x.om")))
        host.done("""{"trouble":null,"bytes":0}""")
        result.end()
    }

    /** Only where the page has been built: npm run app does that. */
    @Test
    fun `the page and its worker get every file with the right kind`() {
        val all = context.assets.list("public/assets").orEmpty()
        assumeTrue(all.isNotEmpty())
        val result = run()
        val client = shadowOf(page).webViewClient
        val get = { path: String -> client.shouldInterceptRequest(page, request("https://localhost/$path"))!! }
        val html = get("saver.html").also { assertEquals("text/html", it.mimeType) }.data.bufferedReader().readText()
        val wanted = Regex("assets/[\\w.-]+\\.js").findAll(html).map { it.value }.toList()
        assertTrue("The page asks for no file", wanted.isNotEmpty())
        for (path in wanted + all.filter { it.startsWith("source.worker") }.map { "assets/$it" }) {
            assertTrue(path, get(path).mimeType.endsWith("/javascript"))
            assertTrue(path, get(path).data.read() >= 0)
        }
        assertEquals("application/wasm", get("assets/${all.single { it.endsWith(".wasm") }}").mimeType)
        host.done("""{"trouble":null,"bytes":0}""")
        result.end()
    }

    private fun request(url: String) = Proxy.newProxyInstance(javaClass.classLoader, arrayOf(WebResourceRequest::class.java)) { _, method, _ ->
        when (method.name) {
            "getUrl" -> Uri.parse(url)
            "getMethod" -> "GET"
            "getRequestHeaders" -> emptyMap<String, String>()
            else -> false
        }
    } as WebResourceRequest
}
