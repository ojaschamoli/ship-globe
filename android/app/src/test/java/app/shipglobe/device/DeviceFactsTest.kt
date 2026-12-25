package app.shipglobe.device

import android.app.ActivityManager
import android.app.Application
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_ETHERNET
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.os.PowerManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetworkCapabilities
import org.robolectric.shadows.ShadowSensor

@RunWith(RobolectricTestRunner::class)
class DeviceFactsTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun `a simple tablet lacks what the star page needs`() {
        val facts = facts(app)
        for (name in listOf("gps", "gyroscope", "rotation", "camera", "unrestricted")) assertFalse(name, facts.getBoolean(name))
    }

    @Test
    fun `finds what the device has`() {
        for (feature in listOf(PackageManager.FEATURE_LOCATION_GPS, PackageManager.FEATURE_CAMERA)) shadowOf(app.packageManager).setSystemFeature(feature, true)
        val sensors = shadowOf(app.getSystemService(SensorManager::class.java))
        for (type in listOf(Sensor.TYPE_GYROSCOPE, Sensor.TYPE_GAME_ROTATION_VECTOR)) sensors.addSensor(ShadowSensor.newInstance(type))
        shadowOf(app.getSystemService(PowerManager::class.java)).setIgnoringBatteryOptimizations(app.packageName, true)
        shadowOf(app.getSystemService(ActivityManager::class.java)).setMemoryInfo(ActivityManager.MemoryInfo().apply { totalMem = 5_800_000_000 })
        val facts = facts(app)
        for (name in listOf("gps", "gyroscope", "rotation", "camera", "unrestricted")) assertTrue(name, facts.getBoolean(name))
        assertEquals(5.8, facts.getDouble("memoryGb"), 0.0)
        for (name in listOf("android", "model")) assertTrue(name, facts.getString(name)!!.isNotBlank())
    }

    @Test
    fun `tells how it is connected, and whether the internet is behind it`() {
        val networks = app.getSystemService(ConnectivityManager::class.java)
        fun over(transport: Int?, internet: Boolean): String {
            val capabilities = transport?.let {
                ShadowNetworkCapabilities.newInstance().also { capabilities ->
                    shadowOf(capabilities).addTransportType(it)
                    if (internet) shadowOf(capabilities).addCapability(NET_CAPABILITY_VALIDATED)
                }
            }
            shadowOf(networks).setNetworkCapabilities(networks.activeNetwork, capabilities)
            return net(app).toString()
        }
        assertEquals("""{"by":"none","internet":false}""", over(null, false))
        assertEquals("""{"by":"wifi","internet":true}""", over(TRANSPORT_WIFI, true))
        assertEquals("""{"by":"wifi","internet":false}""", over(TRANSPORT_WIFI, false))
        assertEquals("""{"by":"wifi","internet":true}""", over(TRANSPORT_ETHERNET, true))
        assertEquals("""{"by":"sim","internet":true}""", over(TRANSPORT_CELLULAR, true))
    }
}
