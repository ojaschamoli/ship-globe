package app.shipglobe

import android.app.Application
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ShellTest {
    private val app = ApplicationProvider.getApplicationContext<Application>()

    @Test
    fun `asks Android only for what the app needs`() {
        val asked = app.packageManager.getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions!!
            .filterNot { it.startsWith(app.packageName) }
            .map { it.removePrefix("android.permission.") }
        assertEquals(listOf("ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_NETWORK_STATE", "FOREGROUND_SERVICE", "FOREGROUND_SERVICE_LOCATION", "INTERNET", "POST_NOTIFICATIONS", "RECEIVE_BOOT_COMPLETED", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", "SCHEDULE_EXACT_ALARM", "USE_EXACT_ALARM", "WAKE_LOCK"), asked.sorted())
    }

    @Test
    fun `never lets Android copy the ship's positions to a cloud`() {
        assertEquals(0, app.applicationInfo.flags and ApplicationInfo.FLAG_ALLOW_BACKUP)
    }
}

class CrashGuardTest {
    @Test
    fun `starts a crashed page again, but gives up when it keeps crashing`() {
        val guard = CrashGuard()
        assertTrue(guard.mayRestart(at = 0))
        assertTrue(guard.mayRestart(at = 5_000))
        assertTrue(guard.mayRestart(at = 10_000))
        assertFalse(guard.mayRestart(at = 15_000))
    }

    @Test
    fun `forgets crashes that were long ago`() {
        val guard = CrashGuard()
        for (minute in 0L..20L step 2) assertTrue(guard.mayRestart(at = minute * 60_000))
    }
}
