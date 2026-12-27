package app.shipglobe.device

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.pm.PackageManager
import android.graphics.Rect
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED
import android.net.NetworkCapabilities.TRANSPORT_CELLULAR
import android.net.NetworkCapabilities.TRANSPORT_ETHERNET
import android.net.NetworkCapabilities.TRANSPORT_WIFI
import android.os.PowerManager
import android.util.Size
import android.util.SizeF
import android.view.WindowManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowCameraCharacteristics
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

    /** A camera whose picture is a little smaller than its sensor. */
    private fun camera(facing: Int, focal: Float, wide: Float = 6.4f) = ShadowCameraCharacteristics.newCameraCharacteristics().also {
        val shadow = Shadow.extract<ShadowCameraCharacteristics>(it)
        shadow.set(CameraCharacteristics.LENS_FACING, facing)
        shadow.set(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS, floatArrayOf(focal))
        shadow.set(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE, SizeF(wide, wide * 0.75f))
        shadow.set(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE, Size(4100, 3080))
        shadow.set(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE, Rect(50, 40, 4050, 3040))
    }

    @Test
    fun `knows how wide the main camera in the back sees`() {
        assertTrue(facts(app).isNull("lens"))
        val cameras = shadowOf(app.getSystemService(CameraManager::class.java))
        cameras.addCamera("1", camera(CameraCharacteristics.LENS_FACING_FRONT, 2.0f))
        assertTrue(facts(app).isNull("lens"))
        cameras.addCamera("0", camera(CameraCharacteristics.LENS_FACING_BACK, 4.7f))
        cameras.addCamera("2", camera(CameraCharacteristics.LENS_FACING_BACK, 1.8f))
        // 6.4 mm for 4,100 pixels, of which 4,000 are in the picture: 6.244 mm behind a lens of 4.7 mm.
        assertEquals(67.2, facts(app).getDouble("lens"), 0.1)
    }

    @Test
    fun `keeps the screen on only while the page wants it`() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val lit = { activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0 }
        assertFalse(lit())
        stayAwake(activity, true)
        assertTrue(lit())
        stayAwake(activity, false)
        assertFalse(lit())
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
