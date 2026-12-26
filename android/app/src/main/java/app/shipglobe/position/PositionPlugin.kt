package app.shipglobe.position

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.POST_NOTIFICATIONS
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import app.shipglobe.device.mayAlwaysRun
import app.shipglobe.device.runWithoutLimits
import app.shipglobe.navigator
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import org.json.JSONObject

/** Tells the page where the ship is, every second while the app is on the screen. */
@CapacitorPlugin(
    name = "Position",
    permissions = [
        Permission(alias = "gps", strings = [ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]),
        Permission(alias = "notices", strings = [POST_NOTIFICATIONS]),
    ],
)
class PositionPlugin : Plugin() {
    private lateinit var navigator: Navigator
    private lateinit var chip: GpsChip
    private val tell = { notifyListeners("status", navigator.status()) }
    private var askedAt = 0L

    override fun load() {
        navigator = context.navigator
        chip = GpsChip(context, navigator)
        navigator.listen(tell)
    }

    override fun handleOnStart() {
        chip.start(SECOND)
        navigator.look()
        tell()
    }

    /** Android stops the recorder now and then, and only lets it start while the app is on the screen. */
    override fun handleOnResume() {
        if (Recorder.wanted(context) && navigator.recordingSince == null) Recorder.start(context)
    }

    override fun handleOnStop() {
        chip.stop()
        navigator.rest()
    }

    override fun handleOnDestroy() {
        chip.stop()
        navigator.forget(tell)
    }

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(navigator.status())

    /** The owner's own reading from a display on the ship. */
    @PluginMethod
    fun type(call: PluginCall) = bridge.executeOnMainThread {
        navigator.typed(fixFrom(call.data))
        call.resolve()
    }

    /** The owner says that they are aboard, ashore, or no longer work on this ship. */
    @PluginMethod
    fun choose(call: PluginCall) = bridge.executeOnMainThread {
        val mode = Mode.valueOf(call.getString("mode")!!.uppercase())
        navigator.choose(mode)
        if (mode == Mode.LEFT) Recorder.stop(context)
        call.resolve()
    }

    /** The log has told that the ship has sailed, but it has not. */
    @PluginMethod
    fun notSailed(call: PluginCall) = bridge.executeOnMainThread {
        navigator.notSailed()
        call.resolve()
    }

    /** The owner says that GPS is right, although it looks fake. */
    @PluginMethod
    fun trust(call: PluginCall) = bridge.executeOnMainThread {
        navigator.trust()
        call.resolve()
    }

    /** The owner has read what the log has decided. */
    @PluginMethod
    fun dismiss(call: PluginCall) = bridge.executeOnMainThread {
        navigator.dismiss()
        call.resolve()
    }

    /** Turns the recorder on or off. */
    @PluginMethod
    fun record(call: PluginCall) {
        when {
            call.data.getBoolean("on").not() -> {
                Recorder.stop(context)
                call.resolve()
            }
            Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED -> requestPermissionForAlias("notices", call, "mayRecord")
            else -> mayRecord(call)
        }
    }

    /** Without notifications it records all the same. Only the sign that it does is missing. */
    @PermissionCallback
    fun mayRecord(call: PluginCall) {
        if (Recorder.start(context) && !context.mayAlwaysRun) runWithoutLimits(activity)
        call.resolve()
    }

    @PluginMethod
    fun track(call: PluginCall) {
        val until = if (call.data.has("until")) call.data.getLong("until") else null
        val rows = navigator.rows(call.data.getLong("since"), until).map { fix ->
            JSONArray(listOf(fix.time, fix.lat, fix.lon, fix.speed?.div(KNOT), fix.course))
        }
        call.resolve(JSObject().put("rows", JSONArray(rows)))
    }

    /** How often GPS worked while recording in the last seven days. */
    @PluginMethod
    fun cabin(call: PluginCall) {
        val now = navigator.time.now()
        val (tries, found, gap) = navigator.track.cabin(now - WEEK, now)
        call.resolve(JSObject().put("tries", tries).put("found", found).put("longestGapMin", gap))
    }

    /** Does what is missing for GPS to work. */
    @PluginMethod
    fun allow(call: PluginCall) {
        when (navigator.gps) {
            "denied" -> {
                askedAt = SystemClock.elapsedRealtime()
                requestPermissionForAlias("gps", call, "answered")
            }
            "off" -> {
                activity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                call.resolve()
            }
            else -> call.resolve()
        }
    }

    @PermissionCallback
    fun answered(call: PluginCall) {
        // After two refusals Android no longer asks, but refuses at once. Then only its settings help.
        val atOnce = SystemClock.elapsedRealtime() - askedAt < 500
        if (navigator.gps == "denied" && atOnce && !activity.shouldShowRequestPermissionRationale(ACCESS_FINE_LOCATION)) {
            activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
        }
        chip.start(SECOND)
        tell()
        call.resolve()
    }

    private companion object {
        const val SECOND = 1_000L
        const val WEEK = 7 * 24 * 3_600_000L
    }
}

/** What the page knows as Status, in src/native/position.ts. */
fun Navigator.status(): JSObject = JSObject()
    .put("mode", state.mode.name.lowercase())
    .put("since", state.since)
    .put("ship", ship?.json() ?: JSONObject.NULL)
    .put("me", state.me?.json() ?: JSONObject.NULL)
    .put("open", state.open?.name?.replaceFirstChar(Char::lowercase) ?: JSONObject.NULL)
    .put("heading", heading ?: JSONObject.NULL)
    .put("saved", savedTime ?: JSONObject.NULL)
    .put("recording", recordingSince != null)
    .put("clockOffset", time.now() - System.currentTimeMillis())
    .put("gps", gps)
    .put("doubt", alarm?.json() ?: JSONObject.NULL)
    .put("satellites", JSObject().put("seen", satellites.first).put("used", satellites.second).put("firstFixMs", firstFixMs ?: JSONObject.NULL))

private fun Alarm.json() = JSObject()
    .put("why", why.name.lowercase())
    .put("since", since)
    .put("miles", miles ?: JSONObject.NULL)
    .put("lat", here.lat)
    .put("lon", here.lon)

fun Fix.json(): JSObject = JSObject()
    .put("time", time)
    .put("lat", lat)
    .put("lon", lon)
    .put("accuracy", accuracy)
    .put("speedKn", speed?.div(KNOT) ?: JSONObject.NULL)
    .put("course", course ?: JSONObject.NULL)
    .put("source", source.name.lowercase())

fun fixFrom(json: JSONObject) = Fix(
    time = json.getLong("time"),
    lat = json.getDouble("lat"),
    lon = json.getDouble("lon"),
    accuracy = json.getDouble("accuracy").toFloat(),
    speed = if (json.isNull("speedKn")) null else json.getDouble("speedKn").toFloat() * KNOT,
    course = if (json.isNull("course")) null else json.getDouble("course").toFloat(),
    source = Source.valueOf(json.getString("source").uppercase()),
)
