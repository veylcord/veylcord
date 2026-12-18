package app.veylcord.launcher.ui

import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import app.veylcord.launcher.Commit
import app.veylcord.launcher.News
import app.veylcord.launcher.Notes
import app.veylcord.launcher.R
import app.veylcord.launcher.Situation
import app.veylcord.launcher.State
import app.veylcord.launcher.Update

/** What there is to update, how it's installed, and what is new in it. */
internal class UpdatesScreen(root: View, private val actions: Actions, private val canUpdate: Boolean) {
    interface Actions {
        fun leave()
        fun check()
        fun update()
        fun updateLauncher()
        fun openRun()
        fun openCommit(sha: String)
        fun openHistory()
        fun openRelease(url: String)
    }

    private val context = root.context
    private val headline: TextView = root.findViewById(R.id.headline)
    private val summary: TextView = root.findViewById(R.id.summary)
    private val progress: ProgressLine = root.findViewById(R.id.progress)
    private val status: StatusView = root.findViewById(R.id.status)
    private val versionsTitle: View = root.findViewById(R.id.versions_title)
    private val versions: VersionTable = root.findViewById(R.id.versions)
    private val releaseTitle: View = root.findViewById(R.id.release_title)
    private val release: FactView = root.findViewById(R.id.fact_release)
    private val channel: FactView = root.findViewById(R.id.fact_channel)
    private val size: FactView = root.findViewById(R.id.fact_size)
    private val released: FactView = root.findViewById(R.id.fact_released)
    private val howTitle: View = root.findViewById(R.id.how_title)
    private val how: LinearLayout = root.findViewById(R.id.how)
    private val notesTitle: TextView = root.findViewById(R.id.notes_title)
    private val notesNote: TextView = root.findViewById(R.id.notes_note)
    private val notes: LinearLayout = root.findViewById(R.id.notes)
    private val notesOpen: RowView = root.findViewById(R.id.notes_open)
    private val changesTitle: View = root.findViewById(R.id.changes_title)
    private val changes: LinearLayout = root.findViewById(R.id.changes)
    private val history: RowView = root.findViewById(R.id.history)
    private val dock: View = root.findViewById(R.id.dock)
    private val main: Button = root.findViewById(R.id.main)
    private val second: Button = root.findViewById(R.id.second)

    private var shownNotes: Notes? = null
    private var shownChanges = emptyList<Commit>()
    private var shownSteps = emptyList<Pair<Int, String>>()

    init {
        TopBar(root, actions::leave)
        progress.show(null)
        second.setText(R.string.action_check)
        second.setOnClickListener { actions.check() }
        dock.isVisible = canUpdate
        channel.show(context.getString(R.string.channel_stable).takeIf { canUpdate })
        history.isVisible = canUpdate
        history.setOnClickListener { actions.openHistory() }
    }

    fun show(state: State) {
        showHero(state)
        versionsTitle.isVisible = state.target != null
        versions.isVisible = state.target != null
        versions.show(versionsOf(context, state, canUpdate))
        val notes = state.news.notes
        release.show(notes?.run { tag ?: name })
        size.show(sizeOf(state))
        released.show(notes?.publishedAt?.let(context::date))
        releaseTitle.isVisible = listOf(release, channel, size, released).any { it.isVisible }
        showSteps(state)
        showNotes(state.news)
        showChanges(state.news.changes)
        showButtons(state)
    }

    private fun showHero(state: State) {
        val check = state.check
        val update = state.update
        val (title, body) = when {
            !canUpdate -> R.string.updates_impossible to context.getString(R.string.updates_impossible_body)

            update is Update.Launcher -> R.string.updates_launcher to
                context.getString(R.string.updates_launcher_body, update.versionName)

            hasUpdate(state) -> R.string.home_outdated to outdatedText(context, state)
            check.isRunning -> R.string.updates_checking to null
            check.failure != null -> R.string.check_failed to context.failureText(check.failure)
            check.hasRelease == false -> R.string.updates_none to context.getString(R.string.updates_none_body)

            // What an earlier check found isn't kept, as it's soon out of date.
            check.hasRelease == null -> R.string.updates_unknown to context.getString(R.string.updates_unknown_body)

            state.installed == null ->
                R.string.home_not_installed to context.getString(R.string.updates_not_installed_body)

            else -> R.string.updates_current to context.getString(R.string.updates_current_body)
        }
        headline.show(context.getString(title))
        summary.show(body)
        progress.isVisible = check.isRunning
        val (text, tone) = checkText(context, check, canUpdate)
        status.show(text, tone, check.isRunning)
        // Otherwise the headline says it already.
        status.isVisible = hasUpdate(state) || title in WITH_STATUS || title == R.string.updates_unknown && check.at != null
    }

    /** What has to be downloaded, as far as that's known before the download. */
    private fun sizeOf(state: State): String? {
        val update = state.update
        val isOutdated = update is Update.Parts || update == null && state.situation == Situation.OUTDATED
        val needsDiscord = isOutdated && !state.hasDiscord
        return when {
            update == null -> if (needsDiscord) context.getString(R.string.size_discord) else null
            needsDiscord -> context.getString(R.string.size_with_discord, context.size(update.size))
            else -> context.size(update.size)
        }
    }

    /** The steps of the update that there is, as the launcher does them. */
    private fun showSteps(state: State) {
        val update = state.update
        val steps = when {
            update is Update.Launcher -> listOf(
                R.drawable.ic_download to context.getString(R.string.how_download, context.size(update.size)),
                R.drawable.ic_verified to context.getString(R.string.how_verify),
                R.drawable.ic_phone to context.getString(R.string.how_install_launcher),
            )

            hasUpdate(state) -> listOfNotNull(
                sizeOf(state)?.let { R.drawable.ic_download to context.getString(R.string.how_download, it) },
                R.drawable.ic_verified to context.getString(R.string.how_verify),
                R.drawable.ic_phone to context.getString(
                    if (state.installed?.ours == false) R.string.how_install_foreign else R.string.how_install,
                ),
            )

            else -> emptyList()
        }
        howTitle.isVisible = steps.isNotEmpty()
        how.isVisible = steps.isNotEmpty()
        if (steps == shownSteps) return
        shownSteps = steps
        how.removeAllViews()
        steps.forEachIndexed { index, (icon, text) ->
            val row = LinearLayout(context)
            row.gravity = Gravity.CENTER_VERTICAL
            row.minimumHeight = row.dp(STEP)
            val node = TimelineNode(context)
            node.hasAbove = index > 0
            node.hasBelow = index < steps.lastIndex
            node.show(TimelineNode.Look(icon, R.color.text_dim, fill = R.color.graphite, ring = null))
            row.addView(node, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
            val label = textView(context, R.style.Text_Body)
            label.text = text
            label.setPadding(0, row.dp(6), 0, row.dp(6))
            row.addView(label, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = row.dp(14) })
            how.addView(row, fullWidth())
        }
    }

    private fun showNotes(news: News) {
        val release = news.notes
        notesTitle.show(
            if (release == null) context.getString(R.string.notes)
            else context.getString(R.string.notes_title, release.name),
        )
        notesNote.show(
            when {
                release != null && release.groups.isNotEmpty() -> null
                !canUpdate -> context.getString(R.string.notes_none)
                news.isLoading -> context.getString(R.string.notes_loading)
                release != null -> context.getString(R.string.notes_empty)
                news.hasFailed -> context.getString(R.string.notes_failed)
                else -> context.getString(R.string.notes_none)
            },
        )
        notesOpen.isVisible = release != null
        if (release == shownNotes) return
        shownNotes = release
        notesOpen.setOnClickListener { release?.let { actions.openRelease(it.url) } }
        notes.removeAllViews()
        release?.groups.orEmpty().forEachIndexed { index, group ->
            context.titleOf(group)?.let { notes.addView(titleView(it, group.kind), fullWidth(top = if (index == 0) 8 else 20)) }
            for (entry in group.entries) notes.addView(entryView(entry), fullWidth(top = 6))
        }
    }

    private fun titleView(title: String, kind: Notes.Kind) = textView(context, R.style.Text_Row).apply {
        text = title
        val isSecurity = kind == Notes.Kind.SECURITY
        if (isSecurity) setTextColor(context.getColor(R.color.warning))
        startIcon(kind.icon, if (isSecurity) R.color.warning else R.color.text_dim, size = ICON)
        compoundDrawablePadding = dp(ICON_GAP)
    }

    /** In line with the title, after its icon. */
    private fun entryView(entry: String) = LinearLayout(context).apply {
        val dash = textView(context, R.style.Text_Body)
        dash.text = "–"
        dash.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        addView(dash, LinearLayout.LayoutParams(dp(ICON + ICON_GAP), ViewGroup.LayoutParams.WRAP_CONTENT))
        val text = textView(context, R.style.Text_Body)
        text.text = entry
        addView(text, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    }

    /** The latest few commits. The whole log has a screen of its own. */
    private fun showChanges(list: List<Commit>) {
        val latest = list.take(PREVIEW)
        changesTitle.isVisible = latest.isNotEmpty()
        if (latest == shownChanges) return
        shownChanges = latest
        changes.removeAllViews()
        latest.forEachIndexed { index, commit ->
            val row = CommitHeader(context, canOpen = false)
            row.show(commit, isLatest = index == 0, hasAbove = index > 0, hasBelow = index < latest.lastIndex)
            row.setOnClickListener { actions.openCommit(commit.sha) }
            changes.addView(row, fullWidth())
        }
    }

    private fun fullWidth(top: Int = 0) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply { topMargin = notes.dp(top) }

    private fun showButtons(state: State) {
        second.isEnabled = !state.check.isRunning
        val offer = when {
            state.run?.isRunning == true -> R.string.action_show_run to actions::openRun
            state.update is Update.Launcher -> R.string.action_update_launcher to actions::updateLauncher
            hasUpdate(state) -> R.string.action_update to actions::update
            else -> null
        }
        main.isVisible = offer != null
        main.isEnabled = state.task == null
        if (offer == null) return
        main.show(context.getString(offer.first))
        main.setOnClickListener { offer.second() }
    }

    private companion object {
        /** The headlines that don't say when the last look was. */
        val WITH_STATUS = setOf(R.string.updates_current, R.string.home_not_installed)
        const val PREVIEW = 3
        const val STEP = 44
        const val ICON = 18
        const val ICON_GAP = 10
    }
}

/** What each group of the notes is about. */
internal val Notes.Kind.icon: Int
    get() = when (this) {
        Notes.Kind.FEATURES -> R.drawable.ic_sparkle
        Notes.Kind.IMPROVEMENTS -> R.drawable.ic_trending_up
        Notes.Kind.FIXES -> R.drawable.ic_bug
        Notes.Kind.SECURITY -> R.drawable.ic_shield
        Notes.Kind.OTHER -> R.drawable.ic_list
    }
