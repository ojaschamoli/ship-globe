package app.shipglobe.position

import android.app.NotificationManager
import android.app.PendingIntent
import android.app.PendingIntent.FLAG_IMMUTABLE
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.shipglobe.navigator

/** Tells the owner what the log has decided or cannot decide, and takes their answer. */
class LogNotice : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = when (intent.action) {
        ON_BOARD -> context.navigator.choose(Mode.ABOARD)
        ASHORE -> context.navigator.choose(Mode.ASHORE)
        NOT_SAILED -> context.navigator.notSailed()
        else -> Unit
    }

    companion object {
        private const val OPEN = 3
        private const val ON_BOARD = "onBoard"
        private const val ASHORE = "ashore"
        private const val NOT_SAILED = "notSailed"

        fun show(context: Context, news: News?) {
            val manager = context.getSystemService(NotificationManager::class.java)
            fun notice(title: String, text: String, vararg answers: Pair<String, String>) {
                val notice = Recorder.notice(context, title, text).setAutoCancel(true)
                for ((words, answer) in answers) {
                    notice.addAction(0, words, PendingIntent.getBroadcast(context, OPEN, Intent(context, LogNotice::class.java).setAction(answer), FLAG_IMMUTABLE))
                }
                manager.notify(OPEN, notice.build())
            }
            when (news) {
                News.WentAshore -> notice("You've gone ashore", "The ship stays at its place. Recording is paused.", "I'm on board" to ON_BOARD)
                News.Sailed -> notice("The ship has sailed with you", "If you're on another boat, tap below.", "I'm ashore" to NOT_SAILED)
                News.NotSure -> notice("Are you still on board?", "Until you answer, the ship stays where it was.", "On board" to ON_BOARD, "Ashore" to ASHORE)
                News.StillAway -> notice("Have you left this ship?", "You've been ashore for a day. Tap here if you've signed off.")
                News.BackAboard, null -> manager.cancel(OPEN)
            }
        }
    }
}
