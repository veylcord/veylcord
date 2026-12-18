package app.veylcord.launcher

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URL
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class HistoryTest {
    /** A GitHub on this computer, whose answers the tests choose. */
    private class Server : AutoCloseable {
        val requests = mutableListOf<Pair<String, String?>>()
        var answer: (HttpExchange) -> Unit = { it.sendResponseHeaders(404, -1) }
        private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            createContext("/") { exchange ->
                requests += exchange.requestURI.toString() to exchange.requestHeaders.getFirst("If-None-Match")
                answer(exchange)
                exchange.close()
            }
            start()
        }
        private val address = "http://127.0.0.1:${server.address.port}"
        val opener = Opener { URL(it.replace("https://api.github.com", address)).openConnection() as HttpURLConnection }

        override fun close() = server.stop(0)
    }

    private fun HttpExchange.send(status: Int, body: String = "", headers: Map<String, String> = emptyMap()) {
        headers.forEach { (name, value) -> responseHeaders[name] = listOf(value) }
        val bytes = body.toByteArray()
        sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
        if (bytes.isNotEmpty()) responseBody.write(bytes)
    }

    private fun commit(sha: String, message: String, parents: Int = 1) = """
        {
          "sha": "$sha",
          "html_url": "https://github.com/veylcord/veylcord/commit/$sha",
          "commit": {
            "author": { "name": "Someone", "date": "2026-12-17T18:30:30Z" },
            "message": ${kotlinx.serialization.json.JsonPrimitive(message)},
            "verification": { "verified": true, "reason": "valid" }
          },
          "author": { "login": "someone" },
          "parents": [${List(parents) { "{ \"sha\": \"p$it\" }" }.joinToString()}]
        }
    """.trimIndent()

    @Test
    fun `the kind of a commit is only what its message says`() {
        assertEquals(CommitKind.FIX, kindOf("fix(ios): link the core on macOS", 1))
        assertEquals(CommitKind.FEATURE, kindOf("feat!: plugins", 1))
        assertEquals(CommitKind.MAINTENANCE, kindOf("ci(ios): build only the loader", 1))
        assertEquals(CommitKind.PERFORMANCE, kindOf("perf: faster start", 1))
        assertEquals(CommitKind.FIX, kindOf("Fix lost hooks on arrow functions (1.9.1)", 1))
        assertEquals(CommitKind.MERGE, kindOf("Merge pull request #8 from someone/main", 2))
        assertNull(kindOf("Add files via upload", 1))
        assertNull(kindOf("Add themes (1.9.0)", 1))
        // A word that only looks like a prefix
        assertNull(kindOf("Fixture: a new app for the tests", 1))
        assertNull(kindOf("Merge pull request #8", 1))
    }

    @Test
    fun `a commit keeps its message, author, parents, and signature`() {
        val (commit) = parseCommits("[${commit("3eb8979f", "Fix hooks\r\n\r\nAn instead hook.\n\nSecond paragraph.\n", 2)}]")
        assertEquals("Fix hooks", commit.title)
        assertEquals("An instead hook.\n\nSecond paragraph.", commit.body)
        assertEquals(listOf("someone", "Someone"), listOf(commit.author, commit.authorName))
        assertEquals(listOf("p0", "p1"), commit.parents)
        assertTrue(commit.isVerified)
        assertEquals(Instant.parse("2026-12-17T18:30:30Z"), commit.time)
    }

    @Test
    fun `the details of a commit have its files`() {
        val details = parseDetails(
            """
            {
              "stats": { "total": 94, "additions": 90, "deletions": 4 },
              "files": [
                { "filename": "a.kt", "status": "modified", "additions": 2, "deletions": 2, "patch": "@@" },
                { "filename": "b.kt", "status": "renamed", "previous_filename": "c.kt" },
                { "filename": "d.kt", "status": "added", "additions": 88 },
                { "filename": "e.kt", "status": "something new" }
              ]
            }
            """.trimIndent(),
        )
        assertEquals(90 to 4, details.additions to details.deletions)
        assertEquals(
            listOf(ChangedFile.Status.MODIFIED, ChangedFile.Status.RENAMED, ChangedFile.Status.ADDED, ChangedFile.Status.OTHER),
            details.files.map { it.status },
        )
        assertEquals("c.kt", details.files[1].previousName)
    }

    @Test
    fun `answers are kept for a while, and asked for again with their tag`() {
        Server().use { server ->
            var time = 0L
            val github = GitHub(server.opener, "veylcord/veylcord") { time }
            server.answer = { it.send(200, "[${commit("aaaaaaa1", "One")}]", mapOf("ETag" to "\"1\"")) }
            assertEquals("One", github.commits(1, maxAge = 1000).commits.single().title)

            time = 500
            github.commits(1, maxAge = 1000)
            assertEquals(1, server.requests.size)

            time = 1500
            server.answer = { it.send(304) }
            assertEquals("One", github.commits(1, maxAge = 1000).commits.single().title)
            assertEquals("\"1\"", server.requests.last().second)
            assertEquals("/repos/veylcord/veylcord/commits?per_page=30&page=1", server.requests.last().first)
        }
    }

    @Test
    fun `the pages and the number of commits come from GitHub's links`() {
        Server().use { server ->
            val github = GitHub(server.opener, "veylcord/veylcord")
            val base = "https://api.github.com/repositories/1/commits"
            server.answer = { exchange ->
                if (exchange.requestURI.query == "per_page=1") {
                    exchange.send(200, "[${commit("aaaaaaa1", "One")}]", mapOf("Link" to "<$base?per_page=1&page=2>; rel=\"next\", <$base?per_page=1&page=132>; rel=\"last\""))
                } else {
                    exchange.send(200, "[${commit("aaaaaaa1", "One")}]", mapOf("Link" to "<$base?per_page=30&page=2>; rel=\"next\", <$base?per_page=30&page=5>; rel=\"last\""))
                }
            }
            val first = github.commits(1, maxAge = 0)
            assertTrue(first.hasMore)
            assertEquals(132, github.count(first, maxAge = 0))

            server.answer = { it.send(200, "[${commit("aaaaaaa1", "One")}, ${commit("aaaaaaa2", "Two")}]") }
            val only = github.commits(1, maxAge = 0)
            assertFalse(only.hasMore)
            val asked = server.requests.size
            assertEquals(2, github.count(only, maxAge = 0))
            assertEquals(asked, server.requests.size)
        }
    }

    @Test
    fun `GitHub's limit says when it ends`() {
        Server().use { server ->
            val github = GitHub(server.opener, "veylcord/veylcord")
            server.answer = {
                it.send(403, """{"message":"API rate limit exceeded"}""", mapOf("X-RateLimit-Remaining" to "0", "X-RateLimit-Reset" to "1797620069"))
            }
            val limit = assertFailsWith<LimitException> { github.commits(1, maxAge = 0) }
            assertEquals(Instant.ofEpochSecond(1797620069), limit.until)
            assertEquals(Instant.ofEpochSecond(1797620069), limit.toFailure().until)
            assertEquals(Problem.GITHUB_LIMITED, limit.toFailure().problem)

            // Another reason for 403
            server.answer = { it.send(403, "{}", mapOf("X-RateLimit-Remaining" to "41")) }
            assertEquals(Problem.UPDATE_UNREACHABLE, assertFailsWith<ProblemException> { github.branch(maxAge = 0) }.problem)

            server.answer = { it.send(404) }
            assertNull(github.notes(maxAge = 0))
        }
    }

    @Test
    fun `an answer that is too large is refused`() {
        Server().use { server ->
            val github = GitHub(server.opener, "veylcord/veylcord")
            server.answer = { it.send(200, "x".repeat(2000)) }
            val failure = assertFailsWith<ProblemException> { github.get("/commits/a", maxAge = 0, limit = 1000) }
            assertEquals(Problem.TOO_LARGE, failure.problem)
        }
    }
}
