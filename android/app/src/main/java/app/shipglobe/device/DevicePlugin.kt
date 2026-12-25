package app.shipglobe.device

import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_ETHERNET
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.webkit.WebView
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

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
        .put("unrestricted", context.mayAlwaysRun)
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
