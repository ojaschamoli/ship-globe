package app.shipglobe.alert

import android.app.AlarmManager
import android.app.AlarmManager.ELAPSED_REALTIME_WAKEUP
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.PendingIntent.FLAG_IMMUTABLE
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.edit
import app.shipglobe.MainActivity
import app.shipglobe.R
import app.shipglobe.navigator
import org.json.JSONArray
import org.json.JSONObject

/** Tells the owner of a satellite some minutes before it comes, also with the app closed and the device asleep. */
class Alerts : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val now = context.navigator.time.now()
        val (due, later) = waiting(context).partition { it.getLong("at") <= now + EARLY }
        due.forEach { show(context, it) }
        set(context, JSONArray(later))
    }

    companion object {
        private const val NOTICE = 4
        private const val CHANNEL = "satellites"
        /** Android may ring by a moment too soon. */
        private const val EARLY = 5_000L

        /** @param alerts what the page knows as Alert, in src/starlink/alerts.ts. They take the place of all earlier ones. */
        fun set(context: Context, alerts: JSONArray) {
            context.notes.edit { putString("alerts", alerts.toString()) }
            plan(context)
        }

        /** Sets the alarm for the next one. Android forgets it when the device starts anew. */
        fun plan(context: Context) {
            val alarms = context.getSystemService(AlarmManager::class.java)
            val ring = PendingIntent.getBroadcast(context, 0, Intent(context, Alerts::class.java), FLAG_IMMUTABLE)
            val next = waiting(context).minOfOrNull { it.getLong("at") } ?: return alarms.cancel(ring)
            // The time since the device started: a clock that the owner sets by hand must not move an alert.
            val at = SystemClock.elapsedRealtime() + next - context.navigator.time.now()
            if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(ELAPSED_REALTIME_WAKEUP, at, ring)
            else alarms.setAndAllowWhileIdle(ELAPSED_REALTIME_WAKEUP, at, ring)
        }

        /** Those that are not over yet. */
        private fun waiting(context: Context): List<JSONObject> {
            val now = context.navigator.time.now()
            val all = JSONArray(context.notes.getString("alerts", null) ?: "[]")
            return List(all.length(), all::getJSONObject).filter { it.getLong("until") > now }
        }

        /** With a sound, because it is about the next minutes. It names neither the ship nor its place. */
        private fun show(context: Context, alert: JSONObject) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Satellites you can see", NotificationManager.IMPORTANCE_HIGH))
            val notice = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.icon_small)
                .setContentTitle(alert.getString("title"))
                .setContentText(alert.getString("text"))
                .setStyle(NotificationCompat.BigTextStyle())
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setTimeoutAfter(alert.getLong("until") - context.navigator.time.now())
                .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), FLAG_IMMUTABLE))
            manager.notify(NOTICE, notice.build())
        }
    }
}

private val Context.notes: SharedPreferences get() = getSharedPreferences("alerts", Context.MODE_PRIVATE)
