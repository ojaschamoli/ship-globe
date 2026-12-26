package app.shipglobe.position

import android.location.Location
import android.location.LocationManager
import android.os.SystemClock
import org.junit.rules.ExternalResource
import org.robolectric.shadows.ShadowSystemClock
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.nio.ByteBuffer
import java.time.Duration
import java.util.BitSet
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

/**
 * A made-up coast at the equator. West of 10.05 E is a town, with a river of five cells at 0.0673 N that has
 * a stretch the map takes for land. East of 10.05 E is water, and from 10.2 E on the open sea. The coast north
 * of 0.1 N is on no map.
 */
val COAST = madeUpWater(
    0.0 to 9.9 to { row, _ -> row in 200..204 },
    0.0 to 10.0 to { row, column -> column >= 150 || (row in 200..204 && column !in 60..64) },
    0.0 to 10.1 to { _, _ -> true },
) { lat, lon -> lon > 10.2 && lon < 20 && lat < 5 }

const val BERTH_LAT = 0.05
const val BERTH_LON = 10.0502
const val ANCHORAGE_LON = 10.12

/**
 * A file like the one that tools/build-ports.mjs makes.
 * @param tiles the south-west corner of each, and where there is water in it: by rows from the south and columns from the west
 */
fun madeUpWater(vararg tiles: Pair<Pair<Double, Double>, (Int, Int) -> Boolean>, openSea: (Double, Double) -> Boolean = { _, _ -> false }): Water {
    val sea = BitSet()
    for (row in 0 until 1800) for (column in 0 until 3600) if (openSea(90 - (row + 0.5) / 10, (column + 0.5) / 10 - 180)) sea.set(row * 3600 + column)
    val packedSea = deflate(sea, 3600 * 1800)
    val packed = tiles.map { (corner, wet) ->
        val bits = BitSet()
        val cell = { y: Int, x: Int -> y >= 0 && wet(299 - y, x) }
        for (y in 0 until 300) for (x in 0 until 300) if (cell(y, x) != cell(y - 1, x)) bits.set(y * 300 + x)
        (Math.round(corner.first * 10).toInt() + 900) * 3600 + Math.round(corner.second * 10).toInt() + 1800 to deflate(bits, 90_000)
    }.sortedBy { it.first }
    val out = ByteArrayOutputStream()
    DataOutputStream(out).run {
        writeInt(packed.size)
        var at = 4 + packed.size * 8 + packedSea.size
        for ((key, bytes) in packed) {
            writeInt(key)
            writeInt(at)
            at += bytes.size
        }
        write(packedSea)
        packed.forEach { write(it.second) }
    }
    return Water(ByteBuffer.wrap(out.toByteArray()))
}

private fun deflate(bits: BitSet, size: Int): ByteArray {
    val out = ByteArrayOutputStream()
    DeflaterOutputStream(out, Deflater(9, true)).use { it.write(bits.toByteArray().copyOf((size + 7) / 8)) }
    return out.toByteArray()
}

/** Nobody has told the time yet. Robolectric's own idea of it is 1970, and then every position would look fake. */
class NoInternetTime : ExternalResource() {
    override fun before() = ShadowSystemClock.setNetworkTimeAvailable(false)
}

/** What the chip says a number of minutes after the start, while the device lies still. Five minutes pass before it. */
fun place(lat: Double, lon: Double, minute: Int): Location {
    ShadowSystemClock.advanceBy(Duration.ofMinutes(5))
    return Location(LocationManager.GPS_PROVIDER).apply {
        latitude = lat
        longitude = lon
        accuracy = 5f
        speed = 0f
        time = 1_800_000_000_000 + minute * 60_000L
        elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
    }
}
