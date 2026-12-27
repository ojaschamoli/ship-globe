package app.shipglobe.saver

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewAssetLoader.AssetsPathHandler
import app.shipglobe.alert.Alerts
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** The page saver.html, which works without a screen and shares its store with the app's page. Only for the main thread. */
class HiddenPage(private val web: WebView) {
    private val answer = CompletableDeferred<String>()

    /** What the page knows as host, in src/saver.ts. */
    class Host(private val context: Context, private val order: String, private val answer: CompletableDeferred<String>) {
        @JavascriptInterface
        fun order() = order

        /** Gets a text from the internet. The page itself may only read what a server opens to all pages. */
        @JavascriptInterface
        fun get(url: String): String = try {
            val connection = URL(url).openConnection() as HttpURLConnection
            connection.connectTimeout = 20_000
            connection.readTimeout = 60_000
            val status = connection.responseCode
            val body = if (status < 400) connection.inputStream else connection.errorStream
            answer(status, body?.bufferedReader()?.use { it.readText() } ?: "")
        } catch (_: IOException) {
            answer(0, "")
        }

        private fun answer(status: Int, text: String) = JSONObject().put("status", status).put("text", text).toString()

        /** When to tell the owner of a satellite. */
        @JavascriptInterface
        fun alerts(list: String) = Alerts.set(context, JSONArray(list))

        @JavascriptInterface
        fun done(report: String) {
            answer.complete(report)
        }
    }

    /** @return the page's report, as JSON */
    @SuppressLint("SetJavaScriptEnabled") // It only ever opens the app's own files.
    suspend fun ask(order: String): String = try {
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(Host(web.context, order, answer), "host")
        web.webViewClient = Client()
        // Some versions of the web view ask here for the files of a worker.
        ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(request: WebResourceRequest) = files.shouldInterceptRequest(request.url)
        })
        web.loadUrl("https://localhost/saver.html")
        answer.await()
    } finally {
        web.destroy()
    }

    /** The same address as in the open app, because the store belongs to the address. */
    private val files = AssetsPathHandler(web.context).let { assets ->
        WebViewAssetLoader.Builder().setDomain("localhost").addPathHandler("/") { path -> assets.handle("public/$path") }.build()
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = files.shouldInterceptRequest(request.url)

        /** Without an answer Android would stop the whole app, and with it a running recorder. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            answer.complete("""{"trouble":"stopped","bytes":0}""")
            return true
        }
    }
}
