package app.shipglobe.backup

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import app.shipglobe.navigator
import app.shipglobe.position.Mode
import app.shipglobe.position.Navigator
import app.shipglobe.position.Recorder
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.time.Instant

/** Saves everything that the app knows to a file, and brings it back. The owner chooses the file in Android's own picker. */
@CapacitorPlugin(name = "Backup")
class BackupPlugin : Plugin() {
    private val navigator: Navigator by lazy { context.navigator }

    /** What the last restore has replaced. */
    private val replaced by lazy { File(context.filesDir, "replaced.backup") }

    /** The place that the owner has chosen for the next file. */
    private var place: Uri? = null

    /** It has been read, and waits until the owner wants it. */
    @Volatile
    private var opened: Backup? = null

    /** What this device holds, and whether the last restore can still be taken back. */
    @PluginMethod
    fun held(call: PluginCall) = answer(call) {
        if (navigator.time.now() - replaced.lastModified() > WEEK_MS) replaced.delete()
        val (rows, first, last) = navigator.track.extent()
        JSObject().put("rows", rows).put("first", first ?: JSONObject.NULL).put("last", last ?: JSONObject.NULL).put("replaced", replaced.exists())
    }

    /** Lets the owner choose a place for a new file. What goes into it comes with write(): Android limits how much a call may hold on to while the picker is open. */
    @PluginMethod
    fun choose(call: PluginCall) {
        place = null
        val day = Instant.ofEpochMilli(navigator.time.now()).toString().take(10)
        // Another type would change the end of the name.
        pick(call, Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, "ship-globe-$day.backup"), "chosen")
    }

    @ActivityCallback
    fun chosen(call: PluginCall?, result: ActivityResult) {
        val uri = result.data?.data
        when {
            // Android has started the page again meanwhile. It no longer knows that a file was wanted.
            call == null || call.callbackId == PluginCall.CALLBACK_ID_DANGLING -> uri?.let(::discard)
            uri == null -> call.resolve()
            else -> {
                place = uri
                call.resolve(JSObject().put("chosen", true))
            }
        }
    }

    @PluginMethod
    fun write(call: PluginCall) = gather(call) { backup ->
        val uri = place ?: throw IOException("No place was chosen")
        place = null
        try {
            (context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("No file")).use(backup::write)
        } catch (e: Exception) {
            discard(uri)
            throw e
        }
        JSObject().put("rows", backup.track.size)
    }

    /** An empty file, or half of one, is worse than none. */
    private fun discard(uri: Uri) = bridge.execute { runCatching { DocumentsContract.deleteDocument(context.contentResolver, uri) } }

    /** Storage in the cloud gives the file any type. */
    @PluginMethod
    fun open(call: PluginCall) = pick(call, Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), "read")

    @ActivityCallback
    fun read(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data ?: return call.resolve()
        answer(call) { show(readBackup(context.contentResolver.openInputStream(uri) ?: throw IOException("No file"))) }
    }

    /** Opens what the last restore has replaced, like any other file. */
    @PluginMethod
    fun reopen(call: PluginCall) = answer(call) { show(readBackup(replaced.inputStream())) }

    /** What was opened takes the place of everything on this device, which is kept for a week. */
    @PluginMethod
    fun restore(call: PluginCall) = gather(call) { here ->
        val backup = opened ?: throw IOException("No file is open")
        val copy = File(context.cacheDir, "replaced.backup")
        copy.outputStream().use(here::write)
        navigator.track.bring(backup.track)
        if (!copy.renameTo(replaced)) throw IOException("Could not keep what is here")
        replaced.setLastModified(here.made)
        opened = null
        bridge.executeOnMainThread {
            navigator.restore(backup.log)
            if (navigator.state.mode == Mode.LEFT) Recorder.stop(context)
            call.resolve()
        }
        null
    }

    private fun show(backup: Backup): JSObject {
        if (!navigator.knows(backup.log)) throw FlawedFile(Flaw.BROKEN)
        opened = backup
        val (first, last) = backup.track.firstOrNull()?.time to backup.track.lastOrNull()?.time
        return JSObject().put("made", backup.made).put("rows", backup.track.size).put("page", backup.page)
            .put("first", first ?: JSONObject.NULL).put("last", last ?: JSONObject.NULL)
    }

    /** Collects what the app knows. What the ship's log knows changes on the main thread only. */
    private fun gather(call: PluginCall, work: (Backup) -> JSObject?) = bridge.executeOnMainThread {
        val log = navigator.forBackup()
        answer(call) { work(Backup(navigator.time.now(), log, call.getString("page")!!, navigator.track.since(0))) }
    }

    /** Opens Android's picker. An empty answer to the page tells that the owner went back without a file. */
    private fun pick(call: PluginCall, intent: Intent, then: String) = try {
        startActivityForResult(call, intent.addCategory(Intent.CATEGORY_OPENABLE), then)
    } catch (e: ActivityNotFoundException) {
        call.reject(e.message, LOST)
    }

    /** Works beside the main thread. @param work gives the answer, or null when it answers by itself */
    private fun answer(call: PluginCall, work: () -> JSObject?) = bridge.execute {
        try {
            work()?.let(call::resolve)
        } catch (e: FlawedFile) {
            call.reject(e.message, e.flaw.name.lowercase())
        } catch (e: Exception) {
            // Behind a file there can be another app, which can fail in every way.
            call.reject(e.message, LOST)
        }
    }

    private companion object {
        const val WEEK_MS = 7 * 24 * 3_600_000L
        const val LOST = "lost"
    }
}
