package app.veylcord.launcher

import java.io.IOException
import java.net.HttpURLConnection
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * GitHub's API for one repository, without an account.
 *
 * GitHub allows 60 requests an hour from one network then, and answers that haven't changed count too. So this keeps
 * what it got for a while, and asks again only when that's older than what the caller accepts.
 */
internal class GitHub(
    private val opener: Opener,
    val repository: String,
    private val now: () -> Long = System::currentTimeMillis,
) {
    /** [last] is the number of the last page, where GitHub says it. [at] is when GitHub sent it. */
    class Answer(val body: String, val hasNext: Boolean, val last: Int?, val at: Long)

    private class Kept(val at: Long, val tag: String?, val answer: Answer)

    private val kept = ConcurrentHashMap<String, Kept>()

    /** The address of something in the repository on GitHub's website. */
    fun page(path: String) = "https://github.com/$repository$path"

    /**
     * Gets [path] of the repository, such as "/commits", or null if GitHub doesn't have it.
     * An answer that's younger than [maxAge] milliseconds comes from memory.
     */
    fun get(path: String, maxAge: Long, limit: Int = MAX_BYTES): Answer? {
        val url = "https://api.github.com/repos/$repository$path"
        val old = kept[url]
        if (old != null && now() - old.at < maxAge) return old.answer
        return try {
            opener.use(url, { connection ->
                connection.setRequestProperty("Accept", "application/vnd.github+json")
                old?.tag?.let { connection.setRequestProperty("If-None-Match", it) }
            }) { connection -> answer(url, connection, old, limit) }
        } catch (e: IOException) {
            throw ProblemException(Problem.UPDATE_UNREACHABLE, e.toString(), e)
        }
    }

    private fun answer(url: String, connection: HttpURLConnection, old: Kept?, limit: Int): Answer? =
        when (val status = connection.responseCode) {
            HttpURLConnection.HTTP_OK -> {
                val bytes = connection.inputStream.use { it.readAtMost(limit) }
                    ?: throw ProblemException(Problem.TOO_LARGE, "More than $limit bytes")
                val link = connection.getHeaderField("Link").orEmpty()
                val answer = Answer(
                    bytes.decodeToString(),
                    hasNext = NEXT.containsMatchIn(link),
                    last = LAST.find(link)?.groupValues?.get(1)?.toIntOrNull(),
                    at = now(),
                )
                kept[url] = Kept(now(), connection.getHeaderField("ETag"), answer)
                answer
            }

            HttpURLConnection.HTTP_NOT_MODIFIED -> {
                val kept = old?.answer ?: throw ProblemException(Problem.UPDATE_INVALID, "HTTP 304 without an answer")
                // Still the same, as of now.
                val answer = Answer(kept.body, kept.hasNext, kept.last, now())
                this.kept[url] = Kept(now(), old.tag, answer)
                answer
            }

            HttpURLConnection.HTTP_NOT_FOUND -> {
                kept.remove(url)
                null
            }

            HTTP_TOO_MANY, HttpURLConnection.HTTP_FORBIDDEN -> throw limitOf(connection, status)
            else -> throw ProblemException(Problem.UPDATE_UNREACHABLE, "HTTP $status")
        }

    /** GitHub answers 403 or 429 when the limit is reached, and 403 also for other reasons. */
    private fun limitOf(connection: HttpURLConnection, status: Int): ProblemException {
        val remaining = connection.getHeaderField("X-RateLimit-Remaining")
        val reset = connection.getHeaderField("X-RateLimit-Reset")?.toLongOrNull()?.let(Instant::ofEpochSecond)
        val after = connection.getHeaderField("Retry-After")?.toLongOrNull()?.let { Instant.ofEpochMilli(now()).plusSeconds(it) }
        return if (status == HTTP_TOO_MANY || remaining == "0" || after != null) LimitException(after ?: reset)
        else ProblemException(Problem.UPDATE_UNREACHABLE, "HTTP $status")
    }

    private companion object {
        const val HTTP_TOO_MANY = 429
        const val MAX_BYTES = 1024 * 1024
        val NEXT = Regex("<[^>]*>;\\s*rel=\"next\"")
        val LAST = Regex("<[^>]*[?&]page=(\\d+)[^>]*>;\\s*rel=\"last\"")
    }
}

/** GitHub doesn't answer this network for a while. [until] is when it does again, if GitHub said so. */
internal class LimitException(val until: Instant?) :
    ProblemException(Problem.GITHUB_LIMITED, "GitHub's limit" + (until?.let { " until $it" } ?: ""))
