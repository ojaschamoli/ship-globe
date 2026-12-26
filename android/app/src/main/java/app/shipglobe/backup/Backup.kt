package app.shipglobe.backup

import app.shipglobe.position.Fix
import app.shipglobe.position.Source
import org.json.JSONException
import org.json.JSONObject
import java.io.BufferedReader
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import java.util.zip.ZipException

/**
 * Everything that the app knows about the ship.
 * @property made UTC in ms
 * @property log what the ship's log needs to go on from here
 * @property page what the page adds: settings and logbook, in its own words
 * @property track the ship's positions, oldest first
 */
class Backup(val made: Long, val log: JSONObject, val page: String, val track: List<Fix>) {
    /**
     * Writes a packed text: a line that says what it is, a line with everything but the track, and a line for each position.
     * The packing ends with a check of the whole file.
     */
    fun write(out: OutputStream) = GZIPOutputStream(out.buffered()).bufferedWriter().use { text ->
        text.write("$MAGIC$VERSION\n")
        text.write("${JSONObject().put("made", made).put("rows", track.size).put("log", log).put("page", page)}\n")
        for (fix in track) fix.run { text.write("$time,$lat,$lon,$accuracy,${speed ?: ""},${course ?: ""},${source.ordinal}\n") }
    }
}

/** Why a file cannot be used. The page has words for each. */
enum class Flaw { FOREIGN, BROKEN, NEWER }

class FlawedFile(val flaw: Flaw) : IOException(flaw.name)

private const val MAGIC = "ship-globe backup "
private const val VERSION = 1

/** Reads the whole file, so that nothing is taken from one that is not complete. */
fun readBackup(input: InputStream): Backup = try {
    GZIPInputStream(input.buffered()).bufferedReader().use(::readText)
} catch (e: FlawedFile) {
    throw e
} catch (_: EOFException) {
    throw FlawedFile(Flaw.BROKEN)
} catch (e: ZipException) {
    // It does not even begin like a packed file, or the check at its end fails.
    throw FlawedFile(if (e.message == "Not in GZIP format") Flaw.FOREIGN else Flaw.BROKEN)
} catch (_: JSONException) {
    throw FlawedFile(Flaw.BROKEN)
}

private fun readText(text: BufferedReader): Backup {
    // Another file can be one endless line.
    val start = CharArray(MAGIC.length)
    var have = 0
    while (have < start.size) have += text.read(start, have, start.size - have).also { if (it < 0) throw FlawedFile(Flaw.FOREIGN) }
    if (String(start) != MAGIC) throw FlawedFile(Flaw.FOREIGN)
    val version = text.readLine()?.toIntOrNull() ?: throw FlawedFile(Flaw.BROKEN)
    if (version > VERSION) throw FlawedFile(Flaw.NEWER)
    val head = JSONObject(text.readLine() ?: throw FlawedFile(Flaw.BROKEN))
    val track = text.lineSequence().map { fixFrom(it) ?: throw FlawedFile(Flaw.BROKEN) }.toList()
    if (track.size != head.getInt("rows")) throw FlawedFile(Flaw.BROKEN)
    return Backup(head.getLong("made"), head.getJSONObject("log"), head.getString("page"), track)
}

private fun fixFrom(line: String): Fix? {
    val part = line.split(',')
    if (part.size != 7) return null
    return Fix(
        time = part[0].toLongOrNull() ?: return null,
        lat = part[1].toDoubleOrNull() ?: return null,
        lon = part[2].toDoubleOrNull() ?: return null,
        accuracy = part[3].toFloatOrNull() ?: return null,
        speed = part[4].toFloatOrNull(),
        course = part[5].toFloatOrNull(),
        source = part[6].toIntOrNull()?.let(Source.entries::getOrNull) ?: return null,
    )
}
