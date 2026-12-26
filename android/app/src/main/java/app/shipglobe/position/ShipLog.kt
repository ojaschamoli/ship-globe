package app.shipglobe.position

import app.shipglobe.position.Ground.LAND
import app.shipglobe.position.Ground.UNKNOWN
import app.shipglobe.position.Ground.WATER
import app.shipglobe.position.Mode.ABOARD
import app.shipglobe.position.Mode.ASHORE
import app.shipglobe.position.Mode.LEFT
import app.shipglobe.position.News.NotSure
import app.shipglobe.position.News.Sailed
import app.shipglobe.position.News.StillAway
import app.shipglobe.position.News.WentAshore
import app.shipglobe.position.Who.ME
import app.shipglobe.position.Who.SHIP
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sign
import kotlin.math.sqrt

/** Left means that the owner no longer works on this ship. */
enum class Mode { ABOARD, ASHORE, LEFT }

/** What the owner should hear of, because the log has decided it or cannot decide it. */
enum class News { WentAshore, Sailed, BackAboard, NotSure, StillAway }

/** What the page and the recorder need to know. */
data class State(
    val mode: Mode = ABOARD,
    /** The mode began then. */
    val since: Long = 0,
    /** This ship's first moment. Older positions belong to the one before. */
    val joined: Long = 0,
    /** Where the ship is, as far as anybody knows. */
    val ship: Fix? = null,
    /** The owner, when they are not where the ship is. */
    val me: Fix? = null,
    /** What the owner can still answer or take back. */
    val open: News? = null,
)

/** Where the ship has been lying. The place is an average, because GPS and a ship at anchor both move about. */
data class Stay(val lat: Double, val lon: Double, val from: Long, val to: Long) {
    constructor(fix: Fix) : this(fix.lat, fix.lon, fix.time, fix.time)

    /** Long enough for a berth or an anchorage. Other stops are shorter. */
    val sure get() = to - from >= 30 * MINUTE

    /** Somebody walking about does not move the place. */
    fun with(fix: Fix): Stay {
        val passed = (fix.time - to).coerceAtLeast(0).toDouble()
        val share = if ((fix.speed ?: 0f) >= KNOT) 0.0 else (passed / min(fix.time - from, 60 * MINUTE).coerceAtLeast(1)).coerceAtMost(1.0)
        return copy(lat = lat + (fix.lat - lat) * share, lon = lon + (fix.lon - lon) * share, to = maxOf(to, fix.time))
    }

    fun ship() = Fix(to, lat, lon, 20f, 0f, null, Source.GPS)
}

/**
 * Decides whether the device travels with its ship or only with its owner.
 * @param saved what save() gave before Android closed the app
 * @param ship the last position in the track, for an app that has never saved
 * @param give hands every saved position from a time on to the ship or to its owner
 */
class ShipLog(private val water: Water, saved: JSONObject? = null, ship: Fix? = null, private val give: (from: Long, who: Who) -> Unit) {
    var state = State(ship = ship)
        private set

    private var stay = ship?.let(::Stay)
    /** The ship is taken to lie there until something tells otherwise. */
    private var berthed = false
    /** Nobody looked for a while, so anything can have happened. */
    private var unwatched = false
    /** The owner says that they are on board, so the map must be wrong where it shows land. */
    private var trusted = false
    /** The owner says that they are on board, so the next position tells where the ship is. */
    private var expected = false
    /** The device's last position, whoever has it. */
    private var last: Fix? = null

    /** Signs in a row that the device is with the ship. Below zero: that it is not. */
    private var signs = 0
    private var signedAt = 0L
    private var signsSince = 0L
    private var awaySince: Long? = null
    private var farSince: Long? = null

    /** The ship when its owner was last on board for sure, before the log decided something by itself. */
    private var parted: Fix? = null
    private var decidedAt = 0L

    /** Ashore: has been away from the ship, is beside it again since, and was asked after a day. */
    private var gone = false
    private var backSince: Long? = null
    private var offered = false

    init {
        if (saved != null) restore(saved)
    }

    /** Everything it must still know after Android has closed the app. */
    fun save(): JSONObject = JSONObject()
        .put("mode", state.mode.name).put("since", state.since).put("joined", state.joined)
        .put("ship", state.ship?.json()).put("me", state.me?.json()).put("open", state.open?.name)
        .put("stay", stay?.run { JSONArray(listOf(lat, lon, from, to)) })
        .put("berthed", berthed).put("unwatched", unwatched).put("trusted", trusted).put("expected", expected)
        .put("last", last?.json()).put("parted", parted?.json()).put("decidedAt", decidedAt)
        .put("signs", signs).put("signedAt", signedAt).put("signsSince", signsSince)
        .put("awaySince", awaySince).put("farSince", farSince)
        .put("gone", gone).put("backSince", backSince).put("offered", offered)

    /** What another device needs to go on from here: all about the ship. Where its owner went stays on this one. */
    fun forBackup(): JSONObject = ShipLog(water, save()) { _, _ -> }.run {
        state = state.copy(me = null, open = null)
        last = null
        parted = null
        if (state.mode == ASHORE) leave() else settle()
        save()
    }

    private fun restore(from: JSONObject) = from.run {
        fun fix(name: String) = optJSONObject(name)?.let(::fixFrom)
        fun time(name: String) = if (has(name)) getLong(name) else null
        state = State(Mode.valueOf(getString("mode")), getLong("since"), getLong("joined"), fix("ship"), fix("me"), if (has("open")) News.valueOf(getString("open")) else null)
        stay = optJSONArray("stay")?.run { Stay(getDouble(0), getDouble(1), getLong(2), getLong(3)) }
        berthed = getBoolean("berthed")
        unwatched = getBoolean("unwatched")
        trusted = getBoolean("trusted")
        expected = getBoolean("expected")
        last = fix("last")
        parted = fix("parted")
        decidedAt = getLong("decidedAt")
        signs = getInt("signs")
        signedAt = getLong("signedAt")
        signsSince = getLong("signsSince")
        awaySince = time("awaySince")
        farSince = time("farSince")
        gone = getBoolean("gone")
        backSince = time("backSince")
        offered = getBoolean("offered")
    }

    /** The ship lies, if only for some minutes, so its owner can leave it. Or they may already be away. */
    val apart get() = berthed || state.me != null || awaySince != null || stay?.let { it.to - it.from >= 4 * MINUTE } == true

    fun onLand(fix: Fix) = ground(fix) == LAND

    /** It is about to become clear, so the recorder should look more often. */
    fun eager(now: Long) = state.mode == ABOARD && state.open != NotSure && awaySince?.let { now - it < 10 * MINUTE } == true

    /** @param recorder runs since then without a break, null when it is off */
    fun add(fix: Fix, recorder: Long?): News? {
        val seen = maxOf(last?.time ?: 0, state.ship?.time ?: 0)
        last = fix
        return when (state.mode) {
            ABOARD -> aboard(fix, watched = recorder != null && recorder <= seen, unseen = fix.time - seen)
            ASHORE -> ashore(fix)
            LEFT -> null.also { state = state.copy(me = fix) }
        }
    }

    /** Time passes also without GPS. */
    fun look(now: Long): News? {
        if (state.open == Sailed && now - decidedAt >= RECENT) state = state.copy(open = null)
        if (state.mode != ASHORE) return null
        // GPS ends at the ship's side: the owner has gone inside.
        if (backSince != null && now - last!!.time >= 15 * MINUTE) return board()
        if (offered || now - state.since < 24 * 60 * MINUTE) return null
        offered = true
        return tell(StillAway)
    }

    /** The owner has read it, and it is right. */
    fun dismiss() {
        if (state.open != NotSure) state = state.copy(open = null)
    }

    /** Only the owner has left, by water. */
    fun notSailed() {
        if (state.open == Sailed) goAshore(parted!!)
    }

    fun choose(mode: Mode, now: Long) {
        // Just off a launch, the ship is still at its anchorage.
        val arrived = parted != null && stay?.let { it.to - it.from < 15 * MINUTE } == true
        when {
            mode == LEFT -> {
                state = State(LEFT, since = now, joined = now, me = last)
                forget()
            }
            state.mode == LEFT -> {
                state = State(ABOARD, since = now, joined = now)
                forget()
                trusted = true
            }
            mode == state.mode -> if (mode == ABOARD) state.ship?.let(::comeAlong)
            mode == ABOARD -> {
                state = state.copy(mode = ABOARD, since = now, me = null, open = null)
                settle()
                berthed = true
                expected = true
            }
            state.me != null || arrived -> goAshore(whereLeft())
            else -> {
                state = state.copy(mode = ASHORE, since = now, open = null)
                parted = null
                leave()
            }
        }
    }

    /** The owner is on board and trusts GPS: the next position is the ship's. */
    fun trust() {
        expected = true
        trusted = true
    }

    /** The owner has read the ship's position from a display. */
    fun typed(fix: Fix) {
        state = state.copy(ship = fix, me = if (state.mode == ABOARD) null else state.me, open = null)
        if (stay?.let { metres(it.ship(), fix) <= FAR } != true) {
            stay = Stay(fix)
            berthed = state.mode == ASHORE
        }
        parted = null
        settle()
    }

    private fun aboard(fix: Fix, watched: Boolean, unseen: Long): News? {
        val ship = state.ship ?: return null.also { follow(fix) }
        if (expected) {
            expected = false
            if (metres(ship, fix) - fix.accuracy > FAR) {
                val there = parted?.takeIf { fix.time - decidedAt < RECENT }
                if (there != null) comeAlong(there) else follow(fix)
                trusted = true
                return null
            }
        }
        val stay = this.stay ?: Stay(ship)
        val home = if (berthed) stay.ship() else ship
        // Only the distance that is sure.
        val far = (metres(home, fix) - fix.accuracy).coerceAtLeast(0.0)
        val ground = ground(fix)
        val fast = tooFast(fix) || (berthed && !canBe(ship, fix, far))
        val atSea = !fast && water.openSea(fix.lat, fix.lon)

        if (unseen >= 30 * MINUTE && far > FAR) {
            val reachable = far / (unseen / 1000) <= 20 * KNOT
            val elsewhere = !berthed || far > 50 * FAR
            when {
                atSea -> {}
                watched && reachable && elsewhere && (ground != LAND || water.near(fix.lat, fix.lon)) -> return null.also { follow(fix) }
                !watched -> {
                    berthed = true
                    unwatched = true
                }
            }
        }

        val sign = when {
            fast || (ground == LAND && !trusted) -> -1
            ground == WATER -> 1
            else -> 0
        }
        val beside = far <= NEAR
        if (beside) signs = 0 else count(sign, fix.time)
        awaySince = if (beside) null else awaySince ?: fix.time
        farSince = if (far <= FAR) null else farSince ?: fix.time

        if (berthed) {
            if (beside || (sign > 0 && far <= FAR)) {
                this.stay = stay.with(fix)
                state = state.copy(ship = if (sign > 0) fix.lying() else this.stay!!.ship(), me = null, open = null)
                unwatched = false
                return null
            }
            if (atSea || (signs >= 3 && far > FAR)) {
                val told = stay.sure && !atSea
                val there = atBerth()
                follow(fix)
                parted = there
                decidedAt = fix.time
                return if (told) tell(Sailed) else null
            }
        } else if (sign > 0 || (sign == 0 && signs > -2)) {
            follow(fix)
            return null
        }
        if (signs <= -3 && far > FAR) {
            goAshore(whereLeft())
            decidedAt = fix.time
            return tell(WentAshore)
        }
        if (berthed || signs <= -2) state = state.copy(me = fix)
        val unclear = sign == 0 && abs(signs) < 2 && far > if (unwatched) FAR else 5 * FAR
        val long = farSince?.let { fix.time - it >= 20 * MINUTE } == true
        if (state.open == NotSure || !(unclear || long)) return null
        state = state.copy(me = fix)
        return tell(NotSure)
    }

    private fun ashore(fix: Fix): News? {
        state = state.copy(me = fix)
        val far = state.ship?.let { (metres(it, fix) - fix.accuracy).coerceAtLeast(0.0) } ?: Double.MAX_VALUE
        val afloat = !tooFast(fix) && water.openSea(fix.lat, fix.lon)
        if (far > NEAR && !(ground(fix) == WATER && far <= FAR)) {
            gone = true
            backSince = null
        } else if (gone && backSince == null) {
            backSince = fix.time
        }
        if (backSince?.let { fix.time - it >= 10 * MINUTE } == true) return board()
        count(if (afloat && far > FAR) 1 else -1, fix.time)
        if (signs < 2) return null
        val there = state.ship
        give(signsSince, SHIP)
        state = state.copy(mode = ABOARD, since = signsSince, ship = fix, me = null)
        stay = Stay(fix)
        berthed = false
        settle()
        parted = there
        decidedAt = fix.time
        return tell(Sailed)
    }

    /** The owner is back where the ship lies. */
    private fun board(): News {
        val back = backSince!!
        give(back, SHIP)
        stay = stay!!.copy(to = last!!.time)
        berthed = true
        state = state.copy(mode = ABOARD, since = back, ship = stay!!.ship(), me = null, open = null)
        parted = null
        settle()
        return News.BackAboard
    }

    /** The ship is where the device is. */
    private fun follow(fix: Fix) {
        val before = state.ship
        if (before != null && (state.me != null || awaySince != null)) give(before.time + 1, SHIP)
        state = state.copy(ship = fix, me = null)
        stay = stay?.takeIf { metres(it.ship(), fix) <= NEAR + fix.accuracy }?.with(fix) ?: Stay(fix)
        berthed = stay!!.sure
        if (berthed) parted = null
        if (berthed || state.open != Sailed) state = state.copy(open = null)
        if (berthed || signs >= 3) trusted = false
        val afloat = signs.coerceAtLeast(0)
        settle()
        signs = afloat
    }

    /** Everything since the owner was last on board for sure was the ship's as well. */
    private fun comeAlong(there: Fix) {
        val here = last ?: return
        give(there.time + 1, SHIP)
        state = state.copy(mode = ABOARD, ship = here, me = null, open = null)
        stay = Stay(here)
        berthed = false
        parted = null
        settle()
        trusted = true
    }

    /** The ship stayed there, and everything since then was only its owner. */
    private fun goAshore(there: Fix) {
        give(there.time + 1, ME)
        state = state.copy(mode = ASHORE, since = there.time, ship = there, me = last, open = null)
        parted = there
        leave()
        gone = true
    }

    /** Where the ship was when its owner was last on board for sure. */
    private fun whereLeft(): Fix {
        val before = parted
        return when {
            berthed -> atBerth()
            // A launch took the owner from the anchorage to the shore, slowly enough for a ship.
            before != null && last!!.time - before.time < 120 * MINUTE -> before
            else -> state.ship!!
        }
    }

    /** The ship at its berth, when its owner was last beside it. */
    private fun atBerth(): Fix = stay!!.ship().let { it.copy(time = min(it.time, (awaySince ?: Long.MAX_VALUE) - 1)) }

    private fun tell(news: News): News {
        state = state.copy(open = news)
        return news
    }

    private fun leave() {
        val ship = state.ship
        if (!berthed || stay == null) stay = ship?.let(::Stay)
        berthed = true
        gone = false
        backSince = null
        offered = false
        settle()
    }

    /** Nothing is open any more. */
    private fun settle() {
        signs = 0
        awaySince = null
        farSince = null
        unwatched = false
        expected = false
    }

    /** Another ship, or none. */
    private fun forget() {
        stay = null
        berthed = false
        parted = null
        trusted = false
        settle()
    }

    /** Counts signs that follow each other, at most one every twenty seconds. Unclear ones do not count. */
    private fun count(sign: Int, time: Long) {
        if (sign == 0) return
        if (sign != signs.sign) {
            signs = sign
            signsSince = time
        } else if (time - signedAt >= 20_000) {
            signs += sign
        } else {
            return
        }
        signedAt = time
    }

    private fun ground(fix: Fix): Ground = if (fix.accuracy <= 50 || water.openSea(fix.lat, fix.lon)) water.at(fix.lat, fix.lon) else UNKNOWN

    /** Somebody walking on deck is no ship under way. */
    private fun Fix.lying() = if ((speed ?: 0f) < STREAM) copy(speed = 0f, course = null) else this

    /** No tanker is. */
    private fun tooFast(fix: Fix) = (fix.speed ?: 0f) > 25 * KNOT

    /**
     * A tanker that leaves its berth or anchorage needs a long time to get under way. A car or a launch does not.
     * @param far metres from where it lay
     */
    private fun canBe(ship: Fix, fix: Fix, far: Double): Boolean {
        val passed = (fix.time - ship.time) / 1000.0
        val most = ((ship.speed ?: 0f) + STREAM) * passed + GAIN * passed * passed / 2
        return (fix.speed ?: 0f) <= STREAM + sqrt(2 * GAIN * far) && metres(ship, fix) <= most + fix.accuracy + ship.accuracy + 50
    }

    private companion object {
        /** Metres from the ship within which the owner is on board, or as good as. */
        const val NEAR = 300.0
        /** From here on it matters who is moving. */
        const val FAR = 1_000.0
        /** What tide and GPS may add to a ship's own speed, in metres a second. */
        const val STREAM = 3 * KNOT
        /** The most a tanker gains, in metres a second every second. */
        const val GAIN = 0.015
        /** Until then one tap takes back what the log has decided. */
        const val RECENT = 180 * MINUTE
    }
}

private const val MINUTE = 60_000L
