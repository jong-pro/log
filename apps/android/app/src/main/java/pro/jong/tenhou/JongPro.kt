package pro.jong.tenhou

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.Locale

/** jong.pro origin (Gradle property jongproBase). */
val BASE: String = BuildConfig.JONGPRO_BASE

const val TENHOU_URL = "https://tenhou.net/3/"
const val TENHOU_ORIGIN = "https://tenhou.net"
const val CONNECT_SCHEME = "jongpro-app"

val lang: String get() = if (Locale.getDefault().language == "ja") "ja" else "en"

fun playerPage(name: String): String =
    "$BASE/$lang/tenhou/${java.net.URLEncoder.encode(name, "UTF-8").replace("+", "%20")}"

private const val HANDLED_CAP = 1000
private val TOKEN = Regex("^ar_[0-9a-f]{64}$")

fun isToken(s: String?): Boolean = s != null && TOKEN.matches(s)

/**
 * The browser extension's chrome.storage.local state (apps/extension/src/background.ts), in private
 * SharedPreferences (excluded from backups). The token can only submit logs and read the linked names.
 */
class Store(context: Context) {
    private val p = context.getSharedPreferences("jongpro", Context.MODE_PRIVATE)

    val token: String? get() = p.getString("token", null)
    val name: String? get() = p.getString("name", null)
    val names: List<String> get() = list("names")
    val namesAt: Long get() = p.getLong("namesAt", 0)
    val handled: List<String> get() = list("handled")
    val offlineNotified: List<String> get() = list("offlineNotified")
    val backlog: Boolean get() = p.getBoolean("backlog", false)
    val submitted: Int get() = p.getInt("submitted", 0)
    val skipped: Int get() = p.getInt("skipped", 0)
    /** Screen orientation: "landscape" (default, either way up), "portrait" or "auto" (follows the sensor). */
    var orientation: String
        get() = p.getString("orientation", "landscape") ?: "landscape"
        set(v) = p.edit().putString("orientation", v).apply()
    var skippedConnect: Boolean
        get() = p.getBoolean("skippedConnect", false)
        set(v) = p.edit().putBoolean("skippedConnect", v).apply()

    private fun list(key: String): List<String> {
        val a = JSONArray(p.getString(key, "[]"))
        return List(a.length()) { a.getString(it) }
    }

    fun connect(token: String, name: String) = p.edit()
        .putString("token", token).putString("name", name).putString("names", JSONArray(listOf(name)).toString())
        .putBoolean("backlog", true).putInt("skipped", 0).putBoolean("skippedConnect", false).apply()

    fun forget() = p.edit().remove("token").remove("name").remove("names").apply()

    fun disconnected() = p.edit().remove("token").remove("name").remove("names").remove("backlog").apply()

    fun saveMe(name: String?, names: List<String>, submitted: Int, lastSubmitted: String?) = p.edit()
        .putString("name", name).putString("names", JSONArray(names).toString()).putLong("namesAt", System.currentTimeMillis())
        .putInt("submitted", submitted).putString("lastSubmitted", lastSubmitted).apply()

    fun saveOffline(ids: Collection<String>) = p.edit().putString("offlineNotified", capped(ids)).apply()

    fun saveSkipped(handled: Collection<String>, addSkipped: Int) = p.edit()
        .putString("handled", capped(handled)).putInt("skipped", skipped + addSkipped).apply()

    fun saveSubmitted(handled: Collection<String>, accepted: Int) = p.edit()
        .putString("handled", capped(handled)).putBoolean("backlog", false).putInt("submitted", submitted + accepted)
        .apply { if (accepted > 0) putString("lastSubmitted", Instant.now().toString()) }.apply()

    private fun capped(ids: Collection<String>) = JSONArray(ids.toList().takeLast(HANDLED_CAP)).toString()
}

class Api {
    class Reply(val status: Int, val body: String) {
        val ok get() = status in 200..299
    }

    /** GET when body is null, else POST JSON; throws IOException when offline. */
    fun call(path: String, token: String, body: JSONObject? = null): Reply {
        val c = URL("$BASE$path").openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 10_000
            c.readTimeout = 15_000
            c.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                c.requestMethod = "POST"
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = c.responseCode
            val text = (if (status < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            return Reply(status, text)
        } finally {
            c.disconnect()
        }
    }
}

/** A slot as the page script reports it (web/protocol.ts ScanEntry). */
class ScanEntry(val log: String, val uname: List<String>, val eligible: Boolean) {
    companion object {
        fun parseAll(json: String): List<ScanEntry> {
            val entries = JSONObject(json).optJSONArray("entries") ?: return emptyList()
            return (0 until entries.length()).mapNotNull { i ->
                val e = entries.optJSONObject(i) ?: return@mapNotNull null
                val u = e.optJSONArray("uname") ?: return@mapNotNull null
                ScanEntry(e.optString("log"), List(u.length()) { u.optString(it) }, e.optBoolean("eligible"))
            }.filter { it.log.isNotEmpty() }
        }
    }
}

/**
 * The extension's background worker (handleScan, fetchMe) on the native side. Called on one background thread,
 * so scans are handled one at a time and a game is never submitted twice. Returns web/protocol.ts notices.
 */
class Submitter(private val store: Store, private val api: Api = Api()) {

    private fun notice(kind: String, vararg kv: Pair<String, Any>) =
        JSONObject().put("kind", kind).apply { kv.forEach { (k, v) -> put(k, v) } }

    private fun myName(e: ScanEntry, names: List<String>): String? = e.uname.firstOrNull { it.isNotEmpty() && it in names }

    fun handleScan(entries: List<ScanEntry>): JSONArray {
        val out = JSONArray()
        val handled = LinkedHashSet(store.handled)
        val token = store.token
        val name = store.name

        if (token == null || name == null) {
            // Not connected: mention each new ranked game once, so the user knows it wasn't submitted.
            val notified = LinkedHashSet(store.offlineNotified)
            val fresh = entries.filter { it.eligible && it.log !in handled && it.log !in notified }
            if (fresh.isEmpty()) return out
            store.saveOffline(notified + fresh.map { it.log })
            return out.put(notice("offline"))
        }

        var names = store.names.ifEmpty { listOf(name) }
        val fresh = entries.filter { it.eligible && it.log !in handled }
        var mine = fresh.filter { myName(it, names) != null }
        var others = fresh - mine.toSet()
        // A game by a name we don't know may be a newly linked alt: refresh the names (at most once a minute).
        if (others.isNotEmpty() && System.currentTimeMillis() - store.namesAt > 60_000) {
            val me = fetchMe(token)
            if (me is Me.Ok && me.names.isNotEmpty()) {
                names = me.names
                mine = fresh.filter { myName(it, names) != null }
                others = fresh - mine.toSet()
            }
        }
        if (others.isNotEmpty()) {
            handled += others.map { it.log }
            store.saveSkipped(handled, others.size)
            if (!store.backlog) out.put(notice("other", "name" to name))
        }
        if (mine.isEmpty()) return out

        val res = try {
            api.call("/api/ext/tenhou-logs", token, JSONObject().put("ids", JSONArray(mine.map { it.log })))
        } catch (_: IOException) {
            return out // offline: retry on the next scan
        }
        if (res.status == 401) {
            store.forget()
            return out.put(notice("offline"))
        }
        if (res.status == 409) return out.put(notice("link"))
        if (!res.ok) return out

        val results = JSONObject(res.body).optJSONArray("results") ?: JSONArray()
        val accepted = mutableListOf<String>()
        for (i in 0 until results.length()) {
            val r = results.getJSONObject(i)
            val id = r.optString("log_id")
            handled += id
            if (r.optString("status") in setOf("queued", "duplicate")) accepted += id
        }
        store.saveSubmitted(handled, accepted.size)
        if (accepted.size == 1) {
            val e = mine.first { it.log == accepted[0] }
            out.put(notice("one", "log" to e.log, "name" to (myName(e, names) ?: name)))
        } else if (accepted.size > 1) {
            out.put(notice("many", "n" to accepted.size, "name" to name))
        }
        return out
    }

    sealed interface Me {
        data class Ok(val name: String?, val names: List<String>) : Me
        data object Revoked : Me
        data object Offline : Me
    }

    /** Fetches and stores the account (linked names, counts); Revoked clears the token. */
    fun fetchMe(token: String): Me = try {
        val res = api.call("/api/ext/me", token)
        when {
            res.status == 401 -> { store.forget(); Me.Revoked }
            !res.ok -> Me.Offline
            else -> {
                val j = JSONObject(res.body)
                val name = if (j.isNull("name")) null else j.optString("name")
                val arr = j.optJSONArray("names")
                val names = if (arr != null) List(arr.length()) { arr.getString(it) } else listOfNotNull(name)
                store.saveMe(name, names, j.optInt("submitted"), if (j.isNull("lastSubmitted")) null else j.optString("lastSubmitted"))
                Me.Ok(name, names)
            }
        }
    } catch (_: Exception) {
        Me.Offline
    }

    fun disconnect() {
        store.token?.let { t -> try { api.call("/api/ext/disconnect", t, JSONObject()) } catch (_: IOException) {} }
        store.disconnected()
    }
}
