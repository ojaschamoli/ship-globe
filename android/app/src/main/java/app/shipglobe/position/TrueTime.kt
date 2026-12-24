package app.shipglobe.position

/**
 * The right UTC. A device whose clock was set to ship's time by hand can be hours off, and then the
 * age of a position and "now" on the forecast would be wrong too. All values are in ms.
 */
class TrueTime(
    /** Since the device started. Nobody can change it. */
    private val elapsed: () -> Long,
    private val device: () -> Long,
    /** UTC from the internet, when it is known. */
    private val network: () -> Long?,
) {
    /** UTC by GPS at the moment the device started. */
    @Volatile
    private var started: Long? = null

    fun gps(time: Long, elapsed: Long) {
        started = time - elapsed
    }

    fun now(): Long = started?.let { it + elapsed() } ?: network() ?: device()
}
