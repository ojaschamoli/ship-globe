package app.shipglobe.position

import app.shipglobe.position.Reason.JUMP
import app.shipglobe.position.Reason.SPEED
import app.shipglobe.position.Reason.TIME
import app.shipglobe.position.Verdict.FAKE
import app.shipglobe.position.Verdict.GOOD
import app.shipglobe.position.Verdict.WAIT
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

/** Why a position cannot be the ship's. The first one tells the owner the most. */
enum class Reason { JUMP, TIME, SPEED }

/** Wait: it is wrong, but only the next seconds can tell whether that means anything. */
enum class Verdict { GOOD, WAIT, FAKE }

/**
 * GPS looks fake.
 * @property since UTC in ms
 * @property miles how far the ship would have jumped, if that is why
 * @property here what GPS says now
 */
data class Alarm(val why: Reason, val since: Long, val miles: Int?, val here: Fix)

/**
 * Tells whether GPS makes sense for a ship. A strong transmitter can make every receiver around it believe that it is
 * somewhere else. One that moves a ship slowly stays unnoticed.
 * @param saved what save() gave before Android closed the app
 */
class Doubt(saved: JSONObject? = null) {
    var alarm: Alarm? = null
        private set

    /** The last position that made sense. Never one that the owner has typed. */
    private var good: Fix? = null
    /** In ms since the device started. Null after the app was closed. */
    private var goodAt: Long? = null
    /** Where GPS was last while the ship could not be there. */
    private var fake: Fix? = null
    /** The owner trusts GPS all the same, until these have been right once. */
    private val silent = mutableSetOf<Reason>()
    private var wrongSince: Long? = null
    private var rightSince: Long? = null

    init {
        saved?.run {
            good = optJSONObject("good")?.let(::fixFrom)
            fake = optJSONObject("fake")?.let(::fixFrom)
            getJSONArray("silent").run { for (i in 0 until length()) silent += Reason.valueOf(getString(i)) }
            alarm = optJSONObject("alarm")?.run {
                Alarm(Reason.valueOf(getString("why")), getLong("since"), if (has("miles")) getInt("miles") else null, fixFrom(getJSONObject("here")))
            }
        }
    }

    /** Everything it must still know after Android has closed the app. */
    fun save(): JSONObject = JSONObject()
        .put("good", good?.json()).put("fake", fake?.json()).put("silent", JSONArray(silent.map { it.name }))
        .put("alarm", alarm?.run { JSONObject().put("why", why.name).put("since", since).put("miles", miles).put("here", here.json()) })

    /**
     * Only a good position may move the ship or set the clock.
     * @param elapsed when it came, in ms since the device started
     * @param now the right time, as far as the app knows it without this position
     * @param internet UTC from the internet, when it is known
     * @param apart the ship lies, or its owner may already be away from it: then the device can be in a car
     * @param onLand the log takes care of owners who go ashore
     */
    fun judge(fix: Fix, elapsed: Long, now: Long, internet: Long?, apart: Boolean, onLand: Boolean): Verdict {
        val passed = (goodAt?.let { elapsed - it } ?: good?.let { (internet ?: fix.time) - it.time } ?: 0).coerceAtLeast(0) / 1000.0
        // Only the distance that is sure.
        val far = good?.let { metres(it, fix) - it.accuracy - fix.accuracy } ?: 0.0
        val wrong = Reason.entries.filter {
            when (it) {
                JUMP -> far > MILE + passed * if (apart) CAR else SHIP
                TIME -> internet != null && abs(fix.time - internet) > MINUTE
                SPEED -> (fix.speed ?: 0f) > FAST && !apart && !onLand
            }
        }
        silent.retainAll(wrong.toSet())
        val why = wrong.firstOrNull { it !in silent }
        val back = why == null && isBack(fix, passed)
        if (why == JUMP || !back && fake != null) fake = fix
        val before = alarm
        if (before == null && why != null) {
            val since = wrongSince ?: elapsed.also { wrongSince = it }
            if (elapsed - since < SURE_MS) return WAIT
            alarm = alarm(why, now - (elapsed - since), fix)
            return FAKE
        }
        if (before != null) {
            rightSince = if (back) rightSince ?: elapsed else null
            if (!back || elapsed - rightSince!! < MINUTE) {
                alarm = if (why == JUMP && before.why != JUMP) alarm(why, before.since, fix) else before.copy(here = fix)
                return FAKE
            }
        }
        take(fix, elapsed)
        return GOOD
    }

    /** Takes a position as it is: ashore nobody asks where the ship could be. */
    fun take(fix: Fix, elapsed: Long) {
        good = fix
        goodAt = elapsed
        fake = null
        alarm = null
        wrongSince = null
        rightSince = null
    }

    /** The owner says that GPS is right. */
    fun trust() {
        forget()
        silent += listOf(TIME, SPEED)
    }

    /** The next position can be anywhere. */
    fun forget() {
        good = null
        goodAt = null
        fake = null
        alarm = null
        wrongSince = null
        rightSince = null
        silent.clear()
    }

    /**
     * After some hours a ship could well have sailed to the fake place. So the position must also be nearer to where the
     * ship was, or would be now on its old course, than to where GPS was while it was wrong.
     */
    private fun isBack(fix: Fix, passed: Double): Boolean {
        val (from, wrong) = (good ?: return true) to (fake ?: return true)
        return min(metres(from, fix), metres(from.after(passed), fix)) < metres(wrong, fix)
    }

    private fun alarm(why: Reason, since: Long, fix: Fix) = Alarm(why, since, if (why == JUMP) (metres(good!!, fix) / MILE).roundToInt() else null, fix)

    private companion object {
        const val MILE = 1852.0
        const val MINUTE = 60_000L
        /** GPS is wild for a second now and then. */
        const val SURE_MS = 10_000L
        /** No tanker is faster, also with the current, in metres a second. */
        const val SHIP = 25 * KNOT
        const val CAR = 80 * KNOT
        const val FAST = 30 * KNOT
    }
}
