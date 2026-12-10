package pro.jong.tenhou

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Tenhou's web client (https://tenhou.net/3/) in a full-screen WebView, with the jong.pro page script injected
 * into tenhou.net to submit finished games. The tenhou.net origin gives it the same localStorage game list
 * (log0…log39) that the browser extension reads.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var store: Store
    private lateinit var submitter: Submitter
    private val io = Executors.newSingleThreadExecutor()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        submitter = Submitter(store)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        applyOrientation()

        web = WebView(this)
        setContentView(web)
        hideSystemBars()

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // Tenhou keeps the ID, settings and the game list in localStorage
            mediaPlaybackRequiresUserGesture = false // game sounds
            textZoom = 100 // the system font size must not reflow the game's layout
            setSupportZoom(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        web.webChromeClient = WebChromeClient() // JS alert/confirm dialogs
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = route(request.url)
        }
        installScanner()

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState)
        } else if (store.token == null && !store.skippedConnect) {
            // Sign in first; Tenhou loads when the connect screen closes, so no "not connected" toast flashes.
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(this, ConnectActivity::class.java), REQ_CONNECT_FIRST)
        } else {
            web.loadUrl(TENHOU_URL)
        }
    }

    private fun installScanner() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        ) {
            Toast.makeText(this, R.string.webview_too_old, Toast.LENGTH_LONG).show()
            return
        }
        val origins = setOf(TENHOU_ORIGIN)
        WebViewCompat.addWebMessageListener(web, "JongProScan", origins) { _, message, _, isMainFrame, reply ->
            val data = message.data ?: return@addWebMessageListener
            if (!isMainFrame) return@addWebMessageListener
            io.execute {
                val notices = try {
                    submitter.handleScan(ScanEntry.parseAll(data))
                } catch (_: Exception) {
                    JSONArray()
                }
                runOnUiThread { reply.postMessage(JSONObject().put("notices", notices).toString()) }
            }
        }
        val script = assets.open("scanner.js").bufferedReader().use { it.readText() }
        WebViewCompat.addDocumentStartJavaScript(web, script, origins)
    }

    /** Tenhou stays in the WebView; the connect toast opens the connect screen; everything else opens outside. */
    private fun route(uri: Uri): Boolean {
        if (uri.scheme == CONNECT_SCHEME) {
            @Suppress("DEPRECATION")
            startActivityForResult(Intent(this, ConnectActivity::class.java), REQ_CONNECT)
            return true
        }
        val host = uri.host ?: ""
        if (uri.scheme == "https" && (host == "tenhou.net" || host.endsWith(".tenhou.net"))) return false
        openOutside(uri)
        return true
    }

    private fun openOutside(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
        }
    }

    @Deprecated("Activity result API needs androidx.activity; this app stays dependency-light")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_CONNECT_FIRST) web.loadUrl(TENHOU_URL)
        else if (requestCode == REQ_CONNECT && resultCode == RESULT_OK) rescan()
    }

    private fun rescan() = web.evaluateJavascript("window.__jongproRescan && window.__jongproRescan()", null)

    /** Back opens the jong.pro menu (Tenhou's client is a single page, so there's no history to go back through). */
    @Deprecated("Predictive back isn't needed for a full-screen game")
    override fun onBackPressed() = showMenu()

    private fun showMenu() {
        val name = store.name
        val connected = store.token != null && name != null
        val message = if (connected) {
            getString(R.string.status_connected, name) + "\n" + getString(R.string.status_counts, store.submitted, store.skipped)
        } else getString(R.string.status_not_connected)
        val actions = if (connected) {
            listOf(R.string.action_my_page, R.string.action_disconnect, R.string.action_orientation, R.string.action_reload, R.string.action_exit)
        } else listOf(R.string.action_connect, R.string.action_orientation, R.string.action_reload, R.string.action_exit)

        // AlertDialog can't show both a message and items, so the status goes in the title area.
        AlertDialog.Builder(this)
            .setTitle(getString(R.string.menu_title) + " — " + message)
            .setItems(actions.map { getString(it) }.toTypedArray()) { _, i ->
                when (actions[i]) {
                    R.string.action_my_page -> openOutside(Uri.parse(playerPage(name!!)))
                    R.string.action_disconnect -> io.execute { submitter.disconnect(); runOnUiThread { rescan() } }
                    R.string.action_connect -> route(Uri.parse("$CONNECT_SCHEME://connect"))
                    R.string.action_orientation -> chooseOrientation()
                    R.string.action_reload -> web.reload()
                    R.string.action_exit -> finishAndRemoveTask()
                }
            }
            .setNegativeButton(R.string.action_cancel, null)
            .setOnDismissListener { hideSystemBars() }
            .show()
        // Refresh the counts in the background for next time.
        store.token?.let { t -> io.execute { submitter.fetchMe(t) } }
    }

    private fun applyOrientation() {
        requestedOrientation = when (store.orientation) {
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            "auto" -> ActivityInfo.SCREEN_ORIENTATION_FULL_USER
            else -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
    }

    /** Landscape (default), portrait or auto-rotate; changing it doesn't reload Tenhou (configChanges). */
    private fun chooseOrientation() {
        val values = listOf("landscape", "portrait", "auto")
        val labels = listOf(R.string.orientation_landscape, R.string.orientation_portrait, R.string.orientation_auto).map { getString(it) }
        AlertDialog.Builder(this)
            .setTitle(R.string.action_orientation)
            .setSingleChoiceItems(labels.toTypedArray(), values.indexOf(store.orientation).coerceAtLeast(0)) { d, i ->
                store.orientation = values[i]
                applyOrientation()
                d.dismiss()
            }
            .setOnDismissListener { hideSystemBars() }
            .show()
    }

    private fun hideSystemBars() {
        window.insetsController?.let {
            it.hide(WindowInsets.Type.systemBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    // WebView timers are deliberately not paused in onPause: like the official app, the game connection keeps
    // running while briefly switched away.

    override fun onDestroy() {
        io.shutdown()
        web.destroy()
        super.onDestroy()
    }

    private companion object {
        const val REQ_CONNECT_FIRST = 1
        const val REQ_CONNECT = 2
    }
}
