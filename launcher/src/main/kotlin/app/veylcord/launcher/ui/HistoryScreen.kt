package app.veylcord.launcher.ui

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import app.veylcord.launcher.Commit
import app.veylcord.launcher.History
import app.veylcord.launcher.Problem
import app.veylcord.launcher.R

/**
 * Veylcord's commits as a timeline, as GitHub has them. A commit opens to show everything about it, and what it
 * changed. More commits load while the user scrolls down.
 *
 * [open] are the commits that are open, and [focus] is one to open and scroll to once it's there.
 */
internal class HistoryScreen(
    private val root: View,
    private val actions: Actions,
    private val canUpdate: Boolean,
    private val repository: String,
    open: Collection<String>,
    private var focus: String?,
) {
    interface Actions : CommitDetailsView.Actions {
        fun leave()
        fun refresh()
        fun loadMore()
    }

    private class Entry(val header: CommitHeader, var details: CommitDetailsView? = null)

    private val context = root.context
    private val scroll: ScrollView = root.findViewById(R.id.scroll)
    private val stats: View = root.findViewById(R.id.stats)
    private val branch: TextView = root.findViewById(R.id.branch)
    private val tag: TextView = root.findViewById(R.id.tag)
    private val count: TextView = root.findViewById(R.id.count)
    private val source: StatusView = root.findViewById(R.id.source)
    private val statsLine: View = root.findViewById(R.id.stats_line)
    private val state: StateBox = root.findViewById(R.id.state)
    private val list: LinearLayout = root.findViewById(R.id.commits)
    private val moreProgress: ProgressLine = root.findViewById(R.id.more_progress)
    private val footerNote: TextView = root.findViewById(R.id.footer_note)
    private val loadMore: Button = root.findViewById(R.id.load_more)
    private val refresh: ImageButton

    private val opened = open.toMutableSet()
    private val entries = HashMap<String, Entry>()
    private var shown = emptyList<Commit>()
    private var history = History()
    private var spinner: ValueAnimator? = null

    /** The commits that are open, to keep when the screen is made again. */
    val openCommits: Set<String> get() = opened

    init {
        val bar = TopBar(root, actions::leave)
        refresh = bar.action(R.drawable.ic_refresh, R.string.action_refresh) { actions.refresh() }
        refresh.isVisible = canUpdate
        bar.onScroll = ::loadMoreIfNearEnd
        branch.startIcon(R.drawable.ic_branch)
        tag.startIcon(R.drawable.ic_tag)
        count.startIcon(R.drawable.ic_commit)
    }

    fun show(history: History) {
        this.history = history
        spin(history.isLoading)
        refresh.isEnabled = !history.isLoading
        if (!canUpdate) {
            state.show(R.drawable.ic_info, R.string.history_impossible, context.getString(R.string.updates_impossible_body))
            for (view in listOf(stats, source, statsLine, list, loadMore, footerNote, moreProgress)) view.isVisible = false
            return
        }
        showState(history)
        showOverview(history)
        showCommits(history.commits)
        for ((sha, entry) in entries) {
            entry.details?.show(
                hasBelow = sha != shown.lastOrNull()?.sha,
                details = history.details[sha],
                isLoading = sha in history.loadingDetails,
                failure = history.failedDetails[sha],
            )
        }
        showFooter(history)
        // A first page that doesn't fill the screen can't be scrolled to its end.
        root.post(::loadMoreIfNearEnd)
        focusIfThere()
    }

    private fun showState(history: History) {
        val failure = history.failure
        when {
            history.commits.isNotEmpty() -> state.isVisible = false
            history.isLoading -> state.loading(R.string.history_loading)
            failure != null -> state.show(
                if (failure.problem == Problem.GITHUB_LIMITED) R.drawable.ic_timer else R.drawable.ic_error,
                R.string.history_failed,
                context.failureText(failure),
                iconColor = R.color.warning,
                actionText = R.string.action_retry,
                onAction = actions::refresh,
            )
            history.loadedAt != null -> state.show(R.drawable.ic_commit, R.string.history_empty, null)
            // Before the first look
            else -> state.loading(R.string.history_loading)
        }
    }

    private fun showOverview(history: History) {
        val hasCommits = history.commits.isNotEmpty()
        stats.isVisible = hasCommits
        statsLine.isVisible = hasCommits
        val overview = history.overview
        branch.change(overview.branch ?: NOTHING)
        tag.change(overview.tag ?: NOTHING)
        count.change(overview.count?.let { context.number(it) } ?: NOTHING)
        root.findViewById<View>(R.id.stat_branch).contentDescription = "${context.getString(R.string.history_branch)}: ${branch.text}"
        root.findViewById<View>(R.id.stat_tag).contentDescription = "${context.getString(R.string.history_tag)}: ${tag.text}"
        root.findViewById<View>(R.id.stat_count).contentDescription = "${context.getString(R.string.history_count)}: ${count.text}"
        val loadedAt = history.loadedAt
        if (loadedAt != null) {
            source.show(context.getString(R.string.history_source, context.ago(loadedAt)), Tone.QUIET, isWorking = history.isLoading)
        }
        source.isVisible = hasCommits && loadedAt != null
    }

    private fun showCommits(commits: List<Commit>) {
        val isAppended = shown.isNotEmpty() && commits.size > shown.size && commits.subList(0, shown.size) == shown
        when {
            commits == shown -> Unit
            isAppended -> add(commits, from = shown.size, animate = true)
            else -> {
                list.removeAllViews()
                entries.clear()
                add(commits, from = 0, animate = shown.isEmpty())
            }
        }
        shown = commits
        connect()
    }

    private fun add(commits: List<Commit>, from: Int, animate: Boolean) {
        val added = mutableListOf<View>()
        for (index in from until commits.size) {
            val commit = commits[index]
            val day = context.dayOf(commit.time)
            if (index == 0 || context.dayOf(commits[index - 1].time) != day) {
                val header = DayHeader(context)
                header.tag = day
                list.addView(header, MATCH_PARENT, WRAP_CONTENT)
                added += header
            }
            val header = CommitHeader(context, canOpen = true)
            header.tag = commit
            header.setOnClickListener { toggle(commit) }
            list.addView(header, MATCH_PARENT, WRAP_CONTENT)
            added += header
            val entry = Entry(header)
            entries[commit.sha] = entry
            if (commit.sha in opened) {
                entry.details = details(commit).also { list.addView(it, MATCH_PARENT, WRAP_CONTENT) }
                header.open(true, animate = false)
                actions.loadCommit(commit.sha)
            }
        }
        if (animate && Motion.isOn) {
            added.take(ANIMATED).forEachIndexed { index, view ->
                view.alpha = 0f
                view.translationY = view.dp(8f)
                view.animate().alpha(1f).translationY(0f).setStartDelay(index * STAGGER).setDuration(Motion.SHORT)
                    .setInterpolator(Motion.standard)
            }
        }
    }

    /** Draws the line between the first and the last commit, through everything in between. */
    private fun connect() {
        val children = (0 until list.childCount).map(list::getChildAt)
        val first = children.indexOfFirst { it is CommitHeader }
        val last = children.indexOfLast { it is CommitHeader }
        val latest = shown.firstOrNull()?.sha
        children.forEachIndexed { index, view ->
            when (view) {
                is CommitHeader -> {
                    val commit = view.tag as Commit
                    view.show(commit, isLatest = commit.sha == latest, hasAbove = index > first, hasBelow = index < last)
                }
                is DayHeader -> view.show(view.tag as String, hasAbove = index > first, hasBelow = index > first)
            }
        }
    }

    private fun details(commit: Commit) = CommitDetailsView(context, commit, repository, actions).apply {
        show(
            hasBelow = commit.sha != shown.lastOrNull()?.sha,
            details = history.details[commit.sha],
            isLoading = commit.sha in history.loadingDetails,
            failure = history.failedDetails[commit.sha],
        )
    }

    private fun toggle(commit: Commit) {
        val entry = entries[commit.sha] ?: return
        val isOpen = commit.sha !in opened
        if (isOpen) opened += commit.sha else opened -= commit.sha
        val details = entry.details ?: details(commit).also {
            it.visibility = View.GONE
            list.addView(it, list.indexOfChild(entry.header) + 1, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
            entry.details = it
        }
        if (isOpen) actions.loadCommit(commit.sha)
        entry.header.open(isOpen, animate = true)
        Motion.expand(details, isOpen)
    }

    private fun showFooter(history: History) {
        val hasCommits = history.commits.isNotEmpty()
        val failure = history.failure.takeIf { hasCommits }
        moreProgress.isVisible = history.isLoadingMore
        if (history.isLoadingMore) moreProgress.show(null)
        val note = when {
            history.isLoadingMore -> null
            failure != null -> context.getString(R.string.history_more_failed) + " " + context.failureText(failure)
            hasCommits && history.nextPage == null -> context.getString(R.string.history_end)
            else -> null
        }
        footerNote.show(note)
        footerNote.setTextColor(context.getColor(if (failure != null) R.color.warning else R.color.text_faint))
        val button = when {
            history.isLoadingMore || history.isLoading -> null
            failure != null -> R.string.action_retry to if (history.isMoreFailed) actions::loadMore else actions::refresh
            hasCommits && history.nextPage != null -> R.string.action_load_more to actions::loadMore
            else -> null
        }
        loadMore.isVisible = button != null
        if (button != null) {
            loadMore.setText(button.first)
            loadMore.setOnClickListener { button.second() }
        }
    }

    private fun loadMoreIfNearEnd() {
        val history = history
        if (history.nextPage == null || history.isLoading || history.isLoadingMore || history.failure != null) return
        if (history.commits.isEmpty()) return
        val content = scroll.getChildAt(0) ?: return
        if (content.bottom - (scroll.scrollY + scroll.height) < scroll.height) actions.loadMore()
    }

    /** Opens the commit that the screen was opened for, once it's loaded. */
    private fun focusIfThere() {
        val sha = focus ?: return
        val entry = entries[sha] ?: return
        focus = null
        if (sha !in opened) toggle(shown.first { it.sha == sha })
        root.post { scroll.smoothScrollTo(0, (entry.header.top + list.top - scroll.height / 4).coerceAtLeast(0)) }
    }

    private fun spin(isSpinning: Boolean) {
        if (isSpinning == (spinner != null)) return
        spinner?.cancel()
        spinner = null
        refresh.rotation = 0f
        if (!isSpinning || !Motion.isOn) return
        spinner = ObjectAnimator.ofFloat(refresh, View.ROTATION, 0f, 360f).apply {
            duration = Motion.ROUND / 2
            interpolator = LinearInterpolator()
            repeatCount = ValueAnimator.INFINITE
            start()
        }
    }

    private companion object {
        const val NOTHING = "–"

        /** Only so many fade in. The others are out of sight anyway. */
        const val ANIMATED = 12
        const val STAGGER = 24L
    }
}
