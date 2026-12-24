package app.shipglobe.device

import android.app.ActivityManager
import android.app.Application
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.PowerManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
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
}
