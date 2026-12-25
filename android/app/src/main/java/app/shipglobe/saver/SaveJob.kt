package app.shipglobe.saver

import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_ETHERNET
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.os.SystemClock
import android.webkit.WebView
import androidx.lifecycle.Lifecycle.State.STARTED
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import app.shipglobe.navigator
import app.shipglobe.position.status
import com.getcapacitor.JSObject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.util.concurrent.TimeUnit.HOURS
import java.util.concurrent.TimeUnit.MINUTES
import java.util.concurrent.TimeUnit.SECONDS

/** Saves the forecast while the app is closed. The page itself knows whether the last save is still good. */
class SaveJob(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.Main) {
        // The open app saves by itself.
        if (ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(STARTED)) return@withContext Result.retry()
        if (!applicationContext.onWifi) return@withContext Result.success()

        val begun = SystemClock.elapsedRealtime()
        // Android may end the app at any moment, and then nobody is left to write that down.
        write("stopped", bytes = 0, seconds = 0)
        running = true
        val report = try {
            JSONObject(withTimeoutOrNull(LONGEST) { HiddenPage(newWebView(applicationContext)).ask(order()) } ?: """{"trouble":"too slow","bytes":0}""")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            JSONObject().put("trouble", e.message ?: e.javaClass.simpleName).put("bytes", 0)
        } finally {
            running = false
        }
        val trouble = if (report.isNull("trouble")) null else report.getString("trouble")
        write(trouble, report.getLong("bytes"), (SystemClock.elapsedRealtime() - begun) / 1000)
        when {
            trouble == null -> Result.success()
            trouble in HOPELESS || runAttemptCount >= RETRIES -> Result.failure()
            else -> Result.retry()
        }
    }

    /** What src/saver.ts wants to know. */
    private fun order(): String = JSONObject()
        .put("status", applicationContext.navigator.status())
        .put("level", applicationContext.notes.getString("saving", null).takeUnless { it == "asked" } ?: "normal")
        .put("again", inputData.getBoolean("again", false))
        .toString()

    private fun write(trouble: String?, bytes: Long, seconds: Long) = applicationContext.notes.edit()
        .putLong("at", applicationContext.navigator.time.now())
        .putString("trouble", trouble)
        .putLong("bytes", bytes)
        .putLong("seconds", seconds)
        .apply()

    companion object {
        private const val NAME = "save the forecast"
        /** Android gives a job ten minutes. */
        private const val LONGEST = 9 * 60_000L
        /** After so many the job waits for its next turn. */
        private const val RETRIES = 3
        /** Trying again soon would not help. */
        private val HOPELESS = setOf("stopped", "no position")
        private val ON_WIFI = Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build()

        private var running = false
        var newWebView: (Context) -> WebView = ::WebView

        /** @param saving "normal", "low" or "asked", as in src/native/saver.ts */
        fun plan(context: Context, saving: String) {
            context.notes.edit().putString("saving", saving).apply()
            val jobs = WorkManager.getInstance(context)
            if (saving == "asked") {
                jobs.cancelUniqueWork(NAME)
                return
            }
            val work = PeriodicWorkRequestBuilder<SaveJob>(6, HOURS).setConstraints(ON_WIFI).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, MINUTES)
            jobs.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.UPDATE, work.build())
        }

        /** Saves once as soon as the app is closed, to see whether this device lets it. */
        fun test(context: Context) {
            val work = OneTimeWorkRequestBuilder<SaveJob>().setConstraints(ON_WIFI).setInputData(order(again = true))
                .setInitialDelay(20, SECONDS).setBackoffCriteria(BackoffPolicy.LINEAR, 20, SECONDS)
            WorkManager.getInstance(context).enqueueUniqueWork("test saving", ExistingWorkPolicy.REPLACE, work.build())
        }

        /** @param again asks the server also when the last save is still good */
        fun order(again: Boolean): Data = workDataOf("again" to again)

        /** How it went the last time. What the page knows as ClosedRun, in src/native/saver.ts. */
        fun last(context: Context): JSObject? = context.notes.takeIf { it.contains("at") }?.let {
            JSObject()
                .put("at", it.getLong("at", 0))
                .put("trouble", if (running) "running" else it.getString("trouble", null) ?: JSONObject.NULL)
                .put("bytes", it.getLong("bytes", 0))
                .put("seconds", it.getLong("seconds", 0))
        }
    }
}

private val Context.notes: SharedPreferences get() = getSharedPreferences("saver", Context.MODE_PRIVATE)

/** On a WiFi or a cable that does not lead to a SIM card. Android marks the hotspot of a phone as metered. */
val Context.onWifi: Boolean
    get() {
        val networks = getSystemService(ConnectivityManager::class.java)
        val network = networks.getNetworkCapabilities(networks.activeNetwork) ?: return false
        return (network.hasTransport(TRANSPORT_WIFI) || network.hasTransport(TRANSPORT_ETHERNET)) &&
            !network.hasTransport(TRANSPORT_CELLULAR) && network.hasCapability(NET_CAPABILITY_NOT_METERED)
    }
