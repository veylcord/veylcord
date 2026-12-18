package app.veylcord.launcher.ui

import android.content.Context
import android.graphics.Typeface
import android.text.SpannableString
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextUtils
import android.text.method.LinkMovementMethod
import android.text.style.ForegroundColorSpan
import android.text.style.TypefaceSpan
import android.text.style.URLSpan
import android.text.util.Linkify
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.LinearLayout
import app.veylcord.launcher.ChangedFile
import app.veylcord.launcher.Commit
import app.veylcord.launcher.CommitDetails
import app.veylcord.launcher.CommitKind
import app.veylcord.launcher.Failure
import app.veylcord.launcher.R
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

// The parts of the Git log, which the updates show a few of.

internal val CommitKind?.icon: Int
    get() = when (this) {
        CommitKind.FEATURE -> R.drawable.ic_sparkle
        CommitKind.FIX -> R.drawable.ic_bug
        CommitKind.IMPROVEMENT -> R.drawable.ic_trending_up
        CommitKind.PERFORMANCE -> R.drawable.ic_zap
        CommitKind.REFACTOR -> R.drawable.ic_refactor
        CommitKind.DOCUMENTATION -> R.drawable.ic_document
        CommitKind.MAINTENANCE -> R.drawable.ic_wrench
        CommitKind.MERGE -> R.drawable.ic_merge
        null -> R.drawable.ic_commit
    }

internal val CommitKind.label: Int
    get() = when (this) {
        CommitKind.FEATURE -> R.string.kind_feature
        CommitKind.FIX -> R.string.kind_fix
        CommitKind.IMPROVEMENT -> R.string.kind_improvement
        CommitKind.PERFORMANCE -> R.string.kind_performance
        CommitKind.REFACTOR -> R.string.kind_refactor
        CommitKind.DOCUMENTATION -> R.string.kind_docs
        CommitKind.MAINTENANCE -> R.string.kind_maintenance
        CommitKind.MERGE -> R.string.kind_merge
    }

/** Today, yesterday, or the date. */
internal fun Context.dayOf(time: Instant, today: LocalDate = LocalDate.now()): String {
    val day = time.atZone(ZoneId.systemDefault()).toLocalDate()
    return when (day) {
        today -> getString(R.string.history_today)
        today.minusDays(1) -> getString(R.string.history_yesterday)
        else -> date(time)
    }
}

/** For text in the typeface of code, such as a hash. */
private fun code(text: CharSequence) = SpannableString(text).apply {
    setSpan(TypefaceSpan(Typeface.MONOSPACE), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
}

private fun colored(context: Context, text: CharSequence, color: Int) = SpannableString(text).apply {
    setSpan(ForegroundColorSpan(context.getColor(color)), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
}

/**
 * The line of a commit in the timeline: its kind as an icon on the line, the message, and below it the kind, the hash,
 * the author, and how long ago. Its details open below it.
 */
internal class CommitHeader(context: Context, private val canOpen: Boolean) : LinearLayout(context) {
    private val node = TimelineNode(context)
    private val title = textView(context, R.style.Text_Row)
    private val meta = textView(context, R.style.Text_Meta)
    private val arrow = iconView(context, R.drawable.ic_expand, R.color.text_faint)

    var isOpen = false
        private set

    init {
        val page = resources.getDimensionPixelSize(R.dimen.page)
        setPaddingRelative(page, 0, page, 0)
        setBackgroundResource(R.drawable.press)
        addView(node, LayoutParams(WRAP_CONTENT, MATCH_PARENT))
        val texts = LinearLayout(context)
        texts.orientation = VERTICAL
        texts.setPadding(0, dp(PADDING), 0, dp(PADDING))
        texts.addView(title)
        texts.addView(meta, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(2) })
        addView(texts, LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(14) })
        if (canOpen) {
            clipToPadding = false
            addView(arrow, LayoutParams(dp(18), dp(18)).apply {
                gravity = Gravity.TOP
                topMargin = dp(PADDING + 2)
                marginStart = dp(12)
                marginEnd = -dp(3)
            })
        }
        node.center = dp(PADDING) + title.lineHeight / 2
    }

    fun show(commit: Commit, isLatest: Boolean, hasAbove: Boolean, hasBelow: Boolean) {
        node.hasAbove = hasAbove
        node.hasBelow = hasBelow
        node.show(
            if (isLatest) TimelineNode.Look(commit.kind.icon, R.color.lavender, fill = R.color.lavender_deep, ring = R.color.lavender)
            else TimelineNode.Look(commit.kind.icon, R.color.text_dim, fill = R.color.graphite, ring = null),
        )
        title.change(commit.title)
        val line = SpannableStringBuilder()
        // Each part stays in one piece, and a line only breaks after a dot.
        fun part(text: CharSequence) {
            if (line.isNotEmpty()) line.append(SEPARATOR)
            val start = line.length
            line.append(text)
            for (index in start until line.length) if (line[index] == ' ') line.replace(index, index + 1, "\u00A0")
        }
        if (isLatest) part(colored(context, context.getString(R.string.history_newest), R.color.lavender))
        commit.kind?.let { part(context.getString(it.label)) }
        part(code(commit.shortId))
        part(commit.author)
        part(context.ago(commit.time))
        meta.change(line)
        val kind = commit.kind?.let { context.getString(it.label) } ?: context.getString(R.string.commit)
        contentDescription = context.getString(
            R.string.commit_description,
            kind,
            commit.title,
            "${commit.shortId}, ${commit.author}, ${context.ago(commit.time)}",
        )
    }

    fun open(isOpen: Boolean, animate: Boolean) {
        this.isOpen = isOpen
        title.maxLines = if (isOpen) Int.MAX_VALUE else CLOSED_LINES
        title.ellipsize = if (isOpen) null else android.text.TextUtils.TruncateAt.END
        Motion.turn(arrow, if (isOpen) 180f else 0f, animate)
    }

    override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(info)
        if (!canOpen) return
        info.addAction(
            if (isOpen) AccessibilityNodeInfo.AccessibilityAction.ACTION_COLLAPSE
            else AccessibilityNodeInfo.AccessibilityAction.ACTION_EXPAND,
        )
    }

    override fun performAccessibilityAction(action: Int, arguments: android.os.Bundle?): Boolean {
        val wanted = when (action) {
            AccessibilityNodeInfo.ACTION_EXPAND -> true
            AccessibilityNodeInfo.ACTION_COLLAPSE -> false
            else -> return super.performAccessibilityAction(action, arguments)
        }
        return if (!canOpen || wanted == isOpen) false else performClick()
    }

    companion object {
        const val PADDING = 10
        const val CLOSED_LINES = 2
        const val SEPARATOR = "\u00A0\u00A0·  "
    }
}

/** A day in the timeline, with the line going through. */
internal class DayHeader(context: Context) : LinearLayout(context) {
    private val node = TimelineNode(context)
    private val text = textView(context, R.style.Text_Group)

    init {
        val page = resources.getDimensionPixelSize(R.dimen.page)
        setPaddingRelative(page, 0, page, 0)
        gravity = Gravity.CENTER_VERTICAL
        addView(node, LayoutParams(WRAP_CONTENT, MATCH_PARENT))
        text.setPadding(0, dp(16), 0, dp(6))
        text.isAccessibilityHeading = true
        addView(text, LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(14) })
    }

    fun show(day: String, hasAbove: Boolean, hasBelow: Boolean) {
        text.change(day)
        node.hasAbove = hasAbove
        node.hasBelow = hasBelow
        node.show(TimelineNode.Look(R.drawable.ic_commit, R.color.text_faint, hasCircle = false))
    }
}

/** What opens below a commit. Built once it's opened, and its changes come later. */
internal class CommitDetailsView(
    context: Context,
    private val commit: Commit,
    private val repository: String,
    private val actions: Actions,
) : LinearLayout(context) {
    interface Actions {
        fun copyHash(sha: String)
        fun openLink(url: String)
        fun loadCommit(sha: String)
    }

    private val node = TimelineNode(context)
    private val content = LinearLayout(context)
    private val changes = LinearLayout(context)
    private var shown: Any? = null

    init {
        val page = resources.getDimensionPixelSize(R.dimen.page)
        setPaddingRelative(page, 0, page, 0)
        addView(node, LayoutParams(WRAP_CONTENT, MATCH_PARENT))
        node.show(TimelineNode.Look(R.drawable.ic_commit, R.color.text_faint, hasCircle = false))
        content.orientation = VERTICAL
        content.setPadding(0, dp(2), 0, dp(14))
        addView(content, LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(14) })

        if (commit.body.isNotBlank()) {
            val body = textView(context, R.style.Text_Body)
            body.text = linked(commit.body)
            body.movementMethod = LinkMovementMethod.getInstance()
            body.setLinkTextColor(context.getColor(R.color.lavender))
            content.addView(body, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { bottomMargin = dp(10) })
        }
        if (commit.isVerified) {
            val verified = StatusView(context, null)
            verified.show(context.getString(R.string.commit_verified), Tone.GOOD, icon = R.drawable.ic_verified)
            content.addView(verified, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { bottomMargin = dp(8) })
        }
        addFacts()
        changes.orientation = VERTICAL
        content.addView(changes, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(10) })
        addButtons()
    }

    fun show(hasBelow: Boolean, details: CommitDetails?, isLoading: Boolean, failure: Failure?) {
        node.hasAbove = hasBelow
        node.hasBelow = hasBelow
        val state = Triple(details, isLoading, failure)
        if (state == shown) return
        shown = state
        changes.removeAllViews()
        when {
            details != null -> showChanges(details)
            failure != null -> {
                val text = textView(context, R.style.Text_Meta)
                text.text = context.getString(R.string.commit_failed) + " " + context.failureText(failure)
                text.setTextColor(context.getColor(R.color.warning))
                changes.addView(text)
                changes.addView(plainButton(R.string.action_retry, R.drawable.ic_refresh) { actions.loadCommit(commit.sha) })
            }
            else -> {
                val text = textView(context, R.style.Text_Meta)
                text.setText(R.string.commit_loading)
                changes.addView(text)
                val line = ProgressLine(context, null)
                line.show(null)
                changes.addView(line, LayoutParams(dp(LOADING_WIDTH), WRAP_CONTENT).apply { topMargin = dp(8) })
            }
        }
    }

    /** Numbers of issues and pull requests, and addresses, open on GitHub. */
    private fun linked(text: String): CharSequence {
        val spannable = SpannableString(text)
        Linkify.addLinks(spannable, Linkify.WEB_URLS)
        for (match in REFERENCE.findAll(text)) {
            val url = "https://github.com/$repository/issues/${match.groupValues[1]}"
            spannable.setSpan(URLSpan(url), match.range.first, match.range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        return spannable
    }

    private fun addFacts() {
        val labels = listOf(R.string.commit, R.string.commit_author, R.string.commit_date, R.string.commit_parents)
            .map(context::getString)
        val probe = textView(context, R.style.Text_Meta)
        val width = labels.maxOf { probe.paint.measureText(it) }.toInt() + dp(12)
        fun fact(label: String, value: CharSequence, style: Int = R.style.Text_Meta) {
            val row = NamedValue(context, width)
            row.setPadding(0, dp(3), 0, dp(3))
            val name = textView(context, R.style.Text_Meta)
            name.text = label
            name.setTextColor(context.getColor(R.color.text_faint))
            row.addView(name, LayoutParams(width, WRAP_CONTENT))
            val text = textView(context, style)
            text.text = value
            text.setTextColor(context.getColor(R.color.text))
            if (value is Spanned && value.getSpans(0, value.length, URLSpan::class.java).isNotEmpty()) {
                text.movementMethod = LinkMovementMethod.getInstance()
                text.setLinkTextColor(context.getColor(R.color.lavender))
            }
            row.addView(text, LayoutParams(0, WRAP_CONTENT, 1f))
            content.addView(row)
        }
        // A hash that doesn't fit on one line breaks only between groups of ten.
        fact(labels[0], commit.sha.chunked(HASH_GROUP).joinToString("\u200B"), R.style.Text_Code)
        fact(labels[1], if (commit.authorName == commit.author) commit.author else "${commit.author} (${commit.authorName})")
        fact(labels[2], context.dateTime(commit.time))
        if (commit.parents.isNotEmpty()) {
            val parents = SpannableStringBuilder()
            for (parent in commit.parents) {
                if (parents.isNotEmpty()) parents.append(", ")
                val start = parents.length
                parents.append(code(parent.take(SHORT)))
                parents.setSpan(URLSpan("https://github.com/$repository/commit/$parent"), start, parents.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            fact(labels[3], parents)
        }
    }

    private fun showChanges(details: CommitDetails) {
        val summary = SpannableStringBuilder()
        summary.append(context.resources.getQuantityString(R.plurals.commit_files, details.files.size, details.files.size))
        summary.append("   ")
        summary.append(colored(context, "+${details.additions}", R.color.good))
        summary.append(" ")
        summary.append(colored(context, "−${details.deletions}", R.color.bad))
        val head = textView(context, R.style.Text_Meta)
        head.text = summary
        head.setTextColor(context.getColor(R.color.text))
        changes.addView(head, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { bottomMargin = dp(4) })
        for (file in details.files.take(SHOWN_FILES)) changes.addView(fileRow(file))
        val more = details.files.size - SHOWN_FILES
        if (more > 0) {
            val text = textView(context, R.style.Text_Meta)
            text.text = context.resources.getQuantityString(R.plurals.commit_more_files, more, more)
            changes.addView(text, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(4) })
        }
    }

    private fun fileRow(file: ChangedFile): View {
        val row = LinearLayout(context)
        row.setPadding(0, dp(3), 0, dp(3))
        val (letter, color) = when (file.status) {
            ChangedFile.Status.ADDED -> "A" to R.color.good
            ChangedFile.Status.MODIFIED -> "M" to R.color.text_dim
            ChangedFile.Status.REMOVED -> "D" to R.color.bad
            ChangedFile.Status.RENAMED -> "R" to R.color.info
            ChangedFile.Status.OTHER -> "·" to R.color.text_faint
        }
        val mark = textView(context, R.style.Text_Code)
        mark.text = letter
        mark.setTextColor(context.getColor(color))
        mark.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        row.addView(mark, LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(8) })
        // The name, and below it where the file is, as the name is what tells files apart.
        val names = LinearLayout(context)
        names.orientation = VERTICAL
        val name = textView(context, R.style.Text_Code)
        name.text = file.name.substringAfterLast('/')
        name.setTextColor(context.getColor(R.color.text))
        names.addView(name)
        val folder = file.name.substringBeforeLast('/', "")
        val where = if (file.status == ChangedFile.Status.RENAMED && file.previousName != null) {
            context.getString(R.string.file_renamed, file.previousName)
        } else folder
        if (where.isNotEmpty()) {
            val path = textView(context, R.style.Text_Meta)
            path.text = where
            path.textSize = PATH_SIZE
            path.isSingleLine = true
            path.ellipsize = TextUtils.TruncateAt.START
            names.addView(path)
        }
        row.addView(names, LayoutParams(0, WRAP_CONTENT, 1f))
        val lines = textView(context, R.style.Text_Code)
        val counts = SpannableStringBuilder()
        if (file.additions > 0) counts.append(colored(context, "+${file.additions}", R.color.good))
        if (file.deletions > 0) {
            if (counts.isNotEmpty()) counts.append(" ")
            counts.append(colored(context, "−${file.deletions}", R.color.bad))
        }
        lines.text = counts
        lines.gravity = Gravity.END
        row.addView(lines, LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10) })
        val status = when (file.status) {
            ChangedFile.Status.ADDED -> context.getString(R.string.file_added)
            ChangedFile.Status.REMOVED -> context.getString(R.string.file_removed)
            ChangedFile.Status.RENAMED -> context.getString(R.string.file_renamed, file.previousName.orEmpty())
            else -> context.getString(R.string.file_modified)
        }
        row.contentDescription = "${file.name}, $status, +${file.additions}, −${file.deletions}"
        row.isFocusable = true
        return row
    }

    private fun addButtons() {
        val buttons = Wrap(context, dp(24))
        buttons.addView(plainButton(R.string.action_copy_hash, R.drawable.ic_copy) { actions.copyHash(commit.sha) })
        buttons.addView(plainButton(R.string.action_open_github, R.drawable.ic_external) { actions.openLink(commit.url) })
        content.addView(buttons, LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(6) })
    }

    private fun plainButton(text: Int, icon: Int, onClick: () -> Unit) = Button(context, null, 0, R.style.Button_Plain).apply {
        setText(text)
        startIcon(icon, R.color.lavender)
        setOnClickListener { onClick() }
    }

    private companion object {
        const val SHORT = 7
        const val SHOWN_FILES = 12
        const val LOADING_WIDTH = 120
        const val PATH_SIZE = 12f
        const val HASH_GROUP = 10
        val REFERENCE = Regex("(?<![\\w/])#(\\d+)\\b")
    }
}

/** The problem, and when it's over, if that's known. */
internal fun Context.failureText(failure: Failure): String {
    val text = getString(failure.problem.message)
    val until = failure.until ?: return text
    return text + " " + getString(R.string.history_limited_until, time(until))
}
