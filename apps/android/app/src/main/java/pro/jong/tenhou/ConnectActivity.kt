package pro.jong.tenhou

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Menu
import android.view.MenuItem
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Signs in to jong.pro and receives an extension token: opens {BASE}/{lang}/extension/connect?app=android, whose
 * Connect button hands the token to the `JongProAndroid` bridge (only exposed to the jong.pro origin) instead of
 * chrome.runtime.sendMessage.
 */
class ConnectActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var store: Store
    private var done = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        title = getString(R.string.connect_title)
        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true) // sign-in providers' captchas
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            // Sign-in (jong.pro, Discord, Supabase) happens in this WebView; app links such as discord:// open outside.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val scheme = request.url.scheme
                if (scheme == "https" || scheme == "http") return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (_: ActivityNotFoundException) {
                }
                return true
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "JongProAndroid", setOf(BASE)) { _, message, _, isMainFrame, reply ->
                val ok = isMainFrame && !done && accept(message.data)
                reply.postMessage(JSONObject().put("ok", ok).toString())
                if (ok) {
                    done = true
                    Toast.makeText(this, getString(R.string.connected_toast, store.name), Toast.LENGTH_LONG).show()
                    setResult(RESULT_OK)
                    Handler(Looper.getMainLooper()).postDelayed({ finish() }, 600)
                }
            }
        } else {
            Toast.makeText(this, R.string.webview_too_old, Toast.LENGTH_LONG).show()
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("$BASE/$lang/extension/connect?app=android")
    }

    private fun accept(data: String?): Boolean {
        val m = try {
            JSONObject(data ?: return false)
        } catch (_: Exception) {
            return false
        }
        val token = m.optString("token")
        val name = m.optString("name")
        if (m.optString("type") != "anyriichi:connect" || !isToken(token) || name.isBlank()) return false
        store.connect(token, name)
        return true
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menu.add(0, SKIP, 0, R.string.skip).setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId != SKIP) return super.onOptionsItemSelected(item)
        store.skippedConnect = true
        finish()
        return true
    }

    @Deprecated("Predictive back isn't needed here")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack()
        else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private companion object {
        const val SKIP = 1
    }
}
