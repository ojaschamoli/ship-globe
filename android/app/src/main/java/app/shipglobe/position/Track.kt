package app.shipglobe.position

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import kotlin.math.max
import kotlin.math.min

/** Whose position it is: ashore, the owner's is not the ship's. */
enum class Who { SHIP, ME }

/**
 * How often GPS worked while recording.
 * @property tries times the recorder looked for a position
 * @property found how many of them brought one
 */
data class Cabin(val tries: Int, val found: Int, val longestGapMin: Int)

/** Every saved position. The file stays on this device. */
class Track(context: Context) : SQLiteOpenHelper(context, "track.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE fix (time INTEGER PRIMARY KEY, lat REAL, lon REAL, accuracy REAL, speed REAL, course REAL, source INTEGER, who INTEGER)")
        // The times during which the recorder ran without a break.
        db.execSQL("CREATE TABLE run (id INTEGER PRIMARY KEY, first INTEGER, last INTEGER)")
    }

    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit

    fun add(fix: Fix, who: Who) {
        val row = ContentValues().apply {
            put("time", fix.time)
            put("lat", fix.lat)
            put("lon", fix.lon)
            put("accuracy", fix.accuracy)
            put("speed", fix.speed)
            put("course", fix.course)
            put("source", fix.source.ordinal)
            put("who", who.ordinal)
        }
        writableDatabase.insertWithOnConflict("fix", null, row, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun remove(time: Long) = writableDatabase.execSQL("DELETE FROM fix WHERE time = $time")

    /** The ship's positions from a time on, oldest first. */
    fun since(time: Long, until: Long = Long.MAX_VALUE): List<Fix> = read("who = ${Who.SHIP.ordinal} AND time BETWEEN $time AND $until ORDER BY time")

    /** The ship's newest position from a time on. */
    fun last(from: Long = 0): Fix? = read("who = ${Who.SHIP.ordinal} AND time >= $from ORDER BY time DESC LIMIT 1").firstOrNull()

    /** Where the bow pointed when the ship last moved, from a time on. */
    fun heading(from: Long): Float? = read("who = ${Who.SHIP.ordinal} AND course IS NOT NULL AND time >= $from ORDER BY time DESC LIMIT 1").firstOrNull()?.course

    /** Gives everything from a time on to the ship or to its owner. */
    fun reassign(from: Long, who: Who) = writableDatabase.execSQL("UPDATE fix SET who = ${who.ordinal} WHERE time >= $from")

    /** Where the owner was without the ship is only kept while the log may still change its mind. */
    fun forgetOwner(before: Long) = writableDatabase.execSQL("DELETE FROM fix WHERE who = ${Who.ME.ordinal} AND time < $before")

    /** The recorder starts. Gives the number under which it says that it is still there. */
    fun startRun(now: Long): Long = writableDatabase.insertOrThrow("run", null, ContentValues().apply { put("first", now); put("last", now) })

    /** The recorder has been there from first to last. Both change when the device learns the right time. */
    fun alive(run: Long, first: Long, last: Long) = writableDatabase.execSQL("UPDATE run SET first = $first, last = $last WHERE id = $run")

    fun cabin(from: Long, to: Long): Cabin {
        var (tries, found, gap) = Triple(0, 0, 0L)
        val fixes = times("SELECT time FROM fix WHERE source = ${Source.GPS.ordinal} AND time BETWEEN ${from - SLACK_MS} AND $to ORDER BY time")
        readableDatabase.rawQuery("SELECT first, last FROM run WHERE last > $from AND first < $to", null).use { run ->
            while (run.moveToNext()) {
                val (first, last) = max(from, run.getLong(0)) to min(to, run.getLong(1))
                for (slot in first..last - EVERY_MS step EVERY_MS) {
                    tries++
                    if (fixes.any { it >= slot - SLACK_MS && it < slot + EVERY_MS }) found++
                }
                val marks = listOf(first) + fixes.filter { it in first..last } + last
                gap = max(gap, marks.zipWithNext { a, b -> b - a }.max())
            }
        }
        return Cabin(tries, found, (gap / 60_000).toInt())
    }

    private fun times(query: String): List<Long> = readableDatabase.rawQuery(query, null).use { c -> List(c.count) { c.moveToNext(); c.getLong(0) } }

    private fun read(where: String): List<Fix> =
        readableDatabase.rawQuery("SELECT time, lat, lon, accuracy, speed, course, source FROM fix WHERE $where", null).use { c ->
            fun Cursor.known(column: Int) = if (isNull(column)) null else getFloat(column)
            List(c.count) {
                c.moveToNext()
                Fix(c.getLong(0), c.getDouble(1), c.getDouble(2), c.getFloat(3), c.known(4), c.known(5), Source.entries[c.getInt(6)])
            }
        }

    companion object {
        /** The recorder looks for a position this often. */
        const val EVERY_MS = 5 * 60_000L

        /** The chip may answer a little early. */
        private const val SLACK_MS = 60_000L
    }
}
