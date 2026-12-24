package app.shipglobe.position

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import androidx.core.content.ContextCompat
import androidx.core.location.GnssStatusCompat
import androidx.core.location.LocationListenerCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.location.LocationRequestCompat

/**
 * Listens to the device's own GPS chip and to nothing else. Android could also guess a place from
 * WiFi names, but a ship's WiFi can be on record at an old port.
 * @param heard gets every answer of the chip: true when it could be trusted
 */
class GpsChip(private val context: Context, private val navigator: Navigator, private val heard: (Boolean) -> Unit = {}) {
    private val manager = context.getSystemService(LocationManager::class.java)
    private val executor = ContextCompat.getMainExecutor(context)
    private var every = 0L

    private val places = object : LocationListenerCompat {
        override fun onLocationChanged(location: Location) = heard(navigator.located(location))

        override fun onProviderEnabled(provider: String) = navigator.changed()

        override fun onProviderDisabled(provider: String) = navigator.changed()
    }

    private val sky = object : GnssStatusCompat.Callback() {
        override fun onSatelliteStatusChanged(status: GnssStatusCompat) =
            navigator.sky(seen = status.satelliteCount, used = (0 until status.satelliteCount).count { status.usedInFix(it) })

        override fun onFirstFix(ttffMillis: Int) {
            navigator.firstFixMs = ttffMillis
        }
    }

    /** Starts to listen, or changes how often. */
    @SuppressLint("MissingPermission") // navigator.gps has looked
    fun start(everyMs: Long) {
        if (everyMs == every || navigator.gps == "denied" || navigator.gps == "missing") return
        // High accuracy also keeps Android from repeating an old place while the device lies still.
        val request = LocationRequestCompat.Builder(everyMs).setQuality(LocationRequestCompat.QUALITY_HIGH_ACCURACY).build()
        LocationManagerCompat.requestLocationUpdates(manager, LocationManager.GPS_PROVIDER, request, executor, places)
        if (every == 0L) LocationManagerCompat.registerGnssStatusCallback(manager, executor, sky)
        every = everyMs
    }

    fun stop() {
        if (every == 0L) return
        manager.removeUpdates(places)
        LocationManagerCompat.unregisterGnssStatusCallback(manager, sky)
        every = 0
    }
}
