package app.shipglobe

import android.os.Bundle
import android.os.SystemClock
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import app.shipglobe.alert.AlertPlugin
import app.shipglobe.backup.BackupPlugin
import app.shipglobe.device.DevicePlugin
import app.shipglobe.position.PositionPlugin
import app.shipglobe.saver.SaverPlugin
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge()
        registerPlugin(PositionPlugin::class.java)
        registerPlugin(DevicePlugin::class.java)
        registerPlugin(SaverPlugin::class.java)
        registerPlugin(BackupPlugin::class.java)
        registerPlugin(AlertPlugin::class.java)
        bridgeBuilder.addWebViewListener(RestartPage())
        super.onCreate(savedInstanceState)
    }

    /** Android sometimes stops the page to free memory. Without an answer it would stop the whole app too. */
    private inner class RestartPage : WebViewListener() {
        override fun onRenderProcessGone(webView: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (!crashes.mayRestart(SystemClock.elapsedRealtime())) return false
            recreate()
            return true
        }
    }

    private companion object {
        /** Outlives the activity, which starts afresh with the page. */
        val crashes = CrashGuard()
    }
}

/** Lets a crashed page start again, but not for ever: a page that crashes at every start would flash on and off. */
class CrashGuard {
    private val recent = ArrayDeque<Long>()

    fun mayRestart(at: Long): Boolean {
        while (recent.isNotEmpty() && at - recent.first() > WINDOW_MS) recent.removeFirst()
        if (recent.size >= MOST) return false
        recent.addLast(at)
        return true
    }

    private companion object {
        const val WINDOW_MS = 60_000L
        const val MOST = 3
    }
}
