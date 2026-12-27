package app.shipglobe.device

import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_ETHERNET
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.view.WindowManager
import android.webkit.WebView
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import kotlin.math.atan

/** Tells the page what this device can do, for the phone check. */
@CapacitorPlugin(name = "Device")
class DevicePlugin : Plugin() {
    @PluginMethod
    fun facts(call: PluginCall) = call.resolve(facts(context))

    @PluginMethod
    fun net(call: PluginCall) = call.resolve(net(context))

    /** Asks the owner to let the app run without Android's battery limits. */
    @PluginMethod
    fun unrestrict(call: PluginCall) {
        runWithoutLimits(activity)
        call.resolve()
    }

    /** The Sky page is looked at without a touch. */
    @PluginMethod
    fun awake(call: PluginCall) {
        val on = call.getBoolean("on") == true
        activity.runOnUiThread {
            stayAwake(activity, on)
            call.resolve()
        }
    }
}

/** What the page knows as Facts, in src/native/device.ts. */
fun facts(context: Context): JSObject {
    val features = context.packageManager
    val sensors = context.getSystemService(SensorManager::class.java)
    val memory = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
    return JSObject()
        .put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
        .put("android", Build.VERSION.RELEASE)
        .put("memoryGb", Math.round(memory.totalMem / 1e8) / 10.0)
        .put("webView", WebView.getCurrentWebViewPackage()?.versionName ?: "")
        .put("gps", features.hasSystemFeature(PackageManager.FEATURE_LOCATION_GPS))
        .put("gyroscope", sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE) != null)
        .put("rotation", sensors.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR) != null)
        .put("camera", features.hasSystemFeature(PackageManager.FEATURE_CAMERA))
        .put("lens", lens(context) ?: JSONObject.NULL)
        .put("unrestricted", context.mayAlwaysRun)
}

/** Degrees that the main camera in the back sees over the longer side of its picture. Null when Android does not know. */
private fun lens(context: Context): Double? = runCatching {
    val cameras = context.getSystemService(CameraManager::class.java)
    cameras.cameraIdList.sorted().map(cameras::getCameraCharacteristics)
        .firstOrNull { it[CameraCharacteristics.LENS_FACING] == CameraCharacteristics.LENS_FACING_BACK }
        ?.let {
            // The size is that of the whole sensor. Its edges are not in the picture.
            val used = it[CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE]!!.width().toDouble() / it[CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE]!!.width
            val wide = it[CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE]!!.width * used
            Math.toDegrees(2 * atan(wide / 2 / it[CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS]!![0]))
        }
}.getOrNull()?.takeIf { it in 30.0..120.0 }

/** Keeps the screen on, or lets it go dark again as usual. */
fun stayAwake(activity: Activity, on: Boolean) = activity.window.run {
    if (on) addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
}

/** How the device is connected. What the page knows as Net, in src/native/device.ts. */
fun net(context: Context): JSObject {
    val networks = context.getSystemService(ConnectivityManager::class.java)
    val network = networks.getNetworkCapabilities(networks.activeNetwork)
    val by = when {
        network == null -> "none"
        network.hasTransport(TRANSPORT_CELLULAR) -> "sim"
        network.hasTransport(TRANSPORT_WIFI) || network.hasTransport(TRANSPORT_ETHERNET) -> "wifi"
        else -> "other"
    }
    return JSObject().put("by", by).put("internet", network?.hasCapability(NET_CAPABILITY_VALIDATED) == true)
}

/** False while Android may stop the recorder to save the battery. */
val Context.mayAlwaysRun: Boolean get() = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)

/** Android's own question about it. */
@SuppressLint("BatteryLife") // The recorder is what the owner has turned on, and this app is in no store.
fun runWithoutLimits(activity: Activity) =
    activity.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.fromParts("package", activity.packageName, null)))
