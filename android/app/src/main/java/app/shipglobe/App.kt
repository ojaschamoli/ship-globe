package app.shipglobe

import android.app.Application
import android.content.Context
import app.shipglobe.position.Navigator

/** Holds what the open page and the recorder share. */
class App : Application() {
    val navigator by lazy { Navigator(this) }
}

val Context.navigator: Navigator get() = (applicationContext as App).navigator
