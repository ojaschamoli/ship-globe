package app.shipglobe.saver

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

/** Lets the page plan the saving that happens while the app is closed. */
@CapacitorPlugin(name = "Saver")
class SaverPlugin : Plugin() {
    @PluginMethod
    fun plan(call: PluginCall) {
        SaveJob.plan(context, call.getString("saving")!!)
        call.resolve()
    }

    @PluginMethod
    fun wifi(call: PluginCall) = call.resolve(JSObject().put("wifi", context.onWifi))

    @PluginMethod
    fun last(call: PluginCall) = call.resolve(JSObject().put("last", SaveJob.last(context) ?: JSONObject.NULL))

    @PluginMethod
    fun test(call: PluginCall) {
        SaveJob.test(context)
        call.resolve()
    }
}
