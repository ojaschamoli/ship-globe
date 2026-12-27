package app.shipglobe.alert

import android.Manifest.permission.POST_NOTIFICATIONS
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/** Lets the page say when the owner wants to be told of a satellite. */
@CapacitorPlugin(name = "Alert", permissions = [Permission(alias = "notices", strings = [POST_NOTIFICATIONS])])
class AlertPlugin : Plugin() {
    @PluginMethod
    fun set(call: PluginCall) {
        Alerts.set(context, call.data.getJSONArray("alerts"))
        call.resolve()
    }

    /** Asks the owner whether the app may show notices, where Android wants that. */
    @PluginMethod
    fun allow(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED) requestPermissionForAlias("notices", call, "answered")
        else answered(call)
    }

    @PermissionCallback
    fun answered(call: PluginCall) = call.resolve(JSObject().put("allowed", NotificationManagerCompat.from(context).areNotificationsEnabled()))
}
