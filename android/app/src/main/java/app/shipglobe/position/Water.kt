package app.shipglobe.position

import android.content.Context
import java.io.FileInputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel.MapMode.READ_ONLY
import java.util.zip.Inflater
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.min

/** The shore is land with water next to it, such as a quay. Neither GPS nor the map is exact enough to tell which side of it somebody is on. */
enum class Ground { WATER, SHORE, LAND, UNKNOWN }

/**
 * Where there is land and where water: in cells of about 40 metres around the ports that take
 * tankers, and roughly far from all coasts. tools/build-ports.mjs makes the file.
 */
class Water(private val file: ByteBuffer) {
    private val count = file.getInt(0)
    private val sea by lazy { unpack(4 + count * 8, WORLD_ROWS * WORLD_COLUMNS / 8) }
    private val tiles = object : LinkedHashMap<Int, ByteArray?>() {
        override fun removeEldestEntry(eldest: Map.Entry<Int, ByteArray?>) = size > 12
    }

    @Synchronized
    fun at(lat: Double, lon: Double): Ground {
        val row = floor((lat + 90) * CELLS).toInt()
        val column = floor((lon + 180) * CELLS).toInt()
        val here = wet(row, column) ?: return if (openSea(lat, lon)) Ground.WATER else Ground.UNKNOWN
        if (here) return Ground.WATER
        val around = (-1..1).flatMap { y -> (-1..1).map { x -> wet(row + y, column + x) } }
        return when {
            true in around -> Ground.SHORE
            null in around -> Ground.UNKNOWN
            else -> Ground.LAND
        }
    }

    /** There is water within about 500 metres, so a ship may lie close by. */
    @Synchronized
    fun near(lat: Double, lon: Double): Boolean {
        val row = floor((lat + 90) * CELLS).toInt()
        val column = floor((lon + 180) * CELLS).toInt()
        val aside = ceil(NEAR / cos(Math.toRadians(lat))).toInt()
        return (-NEAR..NEAR).any { y -> (-aside..aside).any { x -> wet(row + y, column + x) == true } }
    }

    /** More than about five kilometres from any land. */
    fun openSea(lat: Double, lon: Double): Boolean {
        val row = floor((90 - lat) * 10).toInt().coerceIn(0, WORLD_ROWS - 1)
        val at = row * WORLD_COLUMNS + Math.floorMod(floor((lon + 180) * 10).toInt(), WORLD_COLUMNS)
        return sea[at shr 3].toInt() shr (at and 7) and 1 == 1
    }

    /** Null where there is no map. Rows are counted from the south pole. */
    private fun wet(row: Int, column: Int): Boolean? {
        val x = Math.floorMod(column, 360 * CELLS)
        val key = row / SIDE * WORLD_COLUMNS + x / SIDE
        if (key !in tiles) tiles[key] = tile(key)
        return tiles[key]?.let { it[(SIDE - 1 - row % SIDE) * SIDE + x % SIDE] == WET }
    }

    private fun tile(key: Int): ByteArray? {
        var (low, high) = 0 to count - 1
        while (low <= high) {
            val middle = (low + high) / 2
            val found = file.getInt(4 + middle * 8)
            when {
                found < key -> low = middle + 1
                found > key -> high = middle - 1
                else -> return cells(file.getInt(8 + middle * 8))
            }
        }
        return null
    }

    /** From north to south. In the file a bit says that a cell differs from the one north of it. */
    private fun cells(at: Int): ByteArray {
        val cells = ByteArray(SIDE * SIDE)
        if (at == ALL_WATER) cells.fill(WET)
        if (at < 0) return cells
        val bits = unpack(at, (cells.size + 7) / 8)
        for (i in cells.indices) {
            val turns = bits[i shr 3].toInt() shr (i and 7) and 1
            cells[i] = ((if (i < SIDE) 0 else cells[i - SIDE].toInt()) xor turns).toByte()
        }
        return cells
    }

    private fun unpack(at: Int, size: Int): ByteArray {
        val packed = ByteArray(min(file.capacity() - at, size + 100))
        file.duplicate().apply { position(at) }.get(packed)
        val out = ByteArray(size)
        val inflater = Inflater(true)
        inflater.setInput(packed)
        inflater.inflate(out)
        inflater.end()
        return out
    }

    companion object {
        /** In a degree. */
        private const val CELLS = 3000
        private const val NEAR = 13
        /** Cells along a side of a tile, a tenth of a degree. */
        private const val SIDE = 300
        private const val WORLD_ROWS = 1800
        private const val WORLD_COLUMNS = 3600
        private const val ALL_WATER = -2
        private const val WET: Byte = 1

        /** Without the map the app still works. Then it asks its owner more often where they are. */
        fun open(context: Context): Water = try {
            context.assets.openFd("water.bin").use { fd ->
                FileInputStream(fd.fileDescriptor).use { Water(it.channel.map(READ_ONLY, fd.startOffset, fd.declaredLength)) }
            }
        } catch (_: IOException) {
            Water(ByteBuffer.allocate(4))
        }
    }
}
