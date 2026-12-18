package app.veylcord.launcher

import java.time.Instant
import kotlinx.serialization.Serializable

/** A commit of Veylcord, as GitHub has it. Nothing in it is guessed. */
internal data class Commit(
    val sha: String,
    /** The first line of the message. */
    val title: String,
    /** The rest of the message, without the empty lines around it. */
    val body: String,
    /** The GitHub account, or the name in the commit if it isn't connected to one. */
    val author: String,
    /** The name in the commit. */
    val authorName: String,
    val time: Instant,
    val url: String,
    val parents: List<String>,
    /** Whether GitHub has checked the commit's signature. */
    val isVerified: Boolean = false,
) {
    val shortId: String get() = sha.take(SHORT_ID)

    val kind: CommitKind? get() = kindOf(title, parents.size)
}

/** What a commit is about. Only known where the message or the commit itself says it. */
internal enum class CommitKind { FEATURE, FIX, IMPROVEMENT, PERFORMANCE, REFACTOR, DOCUMENTATION, MAINTENANCE, MERGE }

/**
 * Reads the kind from a prefix like "fix(ios):", as in Conventional Commits, or from a first word that says it.
 * Any other message has no kind, as "Add files" could be anything.
 */
internal fun kindOf(title: String, parents: Int): CommitKind? {
    if (parents > 1) return CommitKind.MERGE
    val prefix = PREFIX.matchEntire(title)?.groupValues?.get(1)?.lowercase()
    if (prefix != null) return PREFIXES[prefix]
    val word = title.substringBefore(' ').lowercase()
    return WORDS[word]
}

private val PREFIX = Regex("([A-Za-z]+)(\\([^)]*\\))?!?:\\s.*", RegexOption.DOT_MATCHES_ALL)
private val PREFIXES = mapOf(
    "feat" to CommitKind.FEATURE,
    "feature" to CommitKind.FEATURE,
    "fix" to CommitKind.FIX,
    "bugfix" to CommitKind.FIX,
    "hotfix" to CommitKind.FIX,
    "improve" to CommitKind.IMPROVEMENT,
    "improvement" to CommitKind.IMPROVEMENT,
    "enhance" to CommitKind.IMPROVEMENT,
    "perf" to CommitKind.PERFORMANCE,
    "refactor" to CommitKind.REFACTOR,
    "docs" to CommitKind.DOCUMENTATION,
    "doc" to CommitKind.DOCUMENTATION,
    "chore" to CommitKind.MAINTENANCE,
    "build" to CommitKind.MAINTENANCE,
    "ci" to CommitKind.MAINTENANCE,
    "test" to CommitKind.MAINTENANCE,
    "tests" to CommitKind.MAINTENANCE,
    "style" to CommitKind.MAINTENANCE,
    "deps" to CommitKind.MAINTENANCE,
)
private val WORDS = mapOf(
    "fix" to CommitKind.FIX,
    "fixes" to CommitKind.FIX,
    "fixed" to CommitKind.FIX,
    "improve" to CommitKind.IMPROVEMENT,
    "improves" to CommitKind.IMPROVEMENT,
    "refactor" to CommitKind.REFACTOR,
)

/** What a commit changed. GitHub lists at most 300 files. */
internal data class CommitDetails(val additions: Int, val deletions: Int, val files: List<ChangedFile>)

internal data class ChangedFile(
    val name: String,
    /** The name before, for a file that was renamed. */
    val previousName: String?,
    val status: Status,
    val additions: Int,
    val deletions: Int,
) {
    enum class Status { ADDED, MODIFIED, REMOVED, RENAMED, OTHER }
}

/** What is known about the repository as a whole. Null is for what GitHub didn't say, or couldn't be asked. */
internal data class Overview(val branch: String? = null, val tag: String? = null, val count: Int? = null)

/** [at] is when GitHub sent it, in milliseconds since 1970. */
internal class CommitPage(val commits: List<Commit>, val hasMore: Boolean, val at: Long)

@Serializable
private data class CommitAnswer(
    val sha: String,
    val html_url: String,
    val commit: Inner,
    val author: User? = null,
    val parents: List<Parent> = emptyList(),
) {
    @Serializable
    data class Inner(val message: String, val author: Signature, val verification: Verification? = null)

    @Serializable
    data class Signature(val name: String, val date: String)

    @Serializable
    data class Verification(val verified: Boolean = false)

    @Serializable
    data class User(val login: String)

    @Serializable
    data class Parent(val sha: String)
}

@Serializable
private data class DetailsAnswer(val stats: Stats? = null, val files: List<FileAnswer> = emptyList()) {
    @Serializable
    data class Stats(val additions: Int = 0, val deletions: Int = 0)

    @Serializable
    data class FileAnswer(
        val filename: String,
        val status: String = "",
        val additions: Int = 0,
        val deletions: Int = 0,
        val previous_filename: String? = null,
    )
}

@Serializable
private data class RepositoryAnswer(val default_branch: String? = null)

internal fun parseCommits(text: String): List<Commit> = json.decodeFromString<List<CommitAnswer>>(text).map {
    val message = it.commit.message.replace("\r\n", "\n").trim()
    Commit(
        sha = it.sha,
        title = message.substringBefore('\n').trim(),
        body = message.substringAfter('\n', "").trim(),
        author = it.author?.login ?: it.commit.author.name,
        authorName = it.commit.author.name,
        time = Instant.parse(it.commit.author.date),
        url = it.html_url,
        parents = it.parents.map(CommitAnswer.Parent::sha),
        isVerified = it.commit.verification?.verified == true,
    )
}

internal fun parseDetails(text: String): CommitDetails = json.decodeFromString<DetailsAnswer>(text).run {
    CommitDetails(
        additions = stats?.additions ?: files.sumOf { it.additions },
        deletions = stats?.deletions ?: files.sumOf { it.deletions },
        files = files.map {
            ChangedFile(
                name = it.filename,
                previousName = it.previous_filename,
                status = when (it.status) {
                    "added" -> ChangedFile.Status.ADDED
                    "modified", "changed" -> ChangedFile.Status.MODIFIED
                    "removed" -> ChangedFile.Status.REMOVED
                    "renamed", "copied" -> ChangedFile.Status.RENAMED
                    else -> ChangedFile.Status.OTHER
                },
                additions = it.additions,
                deletions = it.deletions,
            )
        },
    )
}

/** One page of commits on the main branch, the newest first. */
internal fun GitHub.commits(page: Int, maxAge: Long): CommitPage {
    val answer = get("/commits?per_page=$PAGE_SIZE&page=$page", maxAge)
        ?: throw ProblemException(Problem.UPDATE_UNREACHABLE, "HTTP 404")
    return CommitPage(parseCommits(answer.body), answer.hasNext, answer.at)
}

/** What a commit changed. That never changes, so it's only asked once. */
internal fun GitHub.details(sha: String): CommitDetails {
    val answer = get("/commits/$sha", maxAge = Long.MAX_VALUE, limit = MAX_DETAILS_BYTES)
        ?: throw ProblemException(Problem.UPDATE_UNREACHABLE, "HTTP 404")
    return parseDetails(answer.body)
}

/** The branch that the commits are on. */
internal fun GitHub.branch(maxAge: Long): String? =
    get("", maxAge)?.body?.let { json.decodeFromString<RepositoryAnswer>(it).default_branch }

/**
 * How many commits there are. If they fit on [first], that's the number. Otherwise GitHub's pages of a single commit
 * say it, as the number of the last page.
 */
internal fun GitHub.count(first: CommitPage, maxAge: Long): Int? =
    if (!first.hasMore) first.commits.size
    else get("/commits?per_page=1", maxAge)?.last

private const val SHORT_ID = 7
private const val PAGE_SIZE = 30

/** The changes of every file are in the answer too, and a commit can have thousands. */
private const val MAX_DETAILS_BYTES = 8 * 1024 * 1024
