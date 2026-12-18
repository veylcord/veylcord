package app.veylcord.launcher.ui

import android.content.Context
import android.util.AttributeSet
import android.view.Gravity
import android.widget.LinearLayout
import app.veylcord.launcher.R
import app.veylcord.launcher.Run
import app.veylcord.launcher.Stage
import app.veylcord.launcher.StageProgress

/** The parts of an installation below each other, each with its icon, and with how far each of them is. */
internal class StageList(context: Context, attributes: AttributeSet?) : LinearLayout(context, attributes) {
    init {
        orientation = VERTICAL
    }

    fun show(run: Run) {
        val stages = run.kind.stages
        while (childCount > stages.size) removeViewAt(childCount - 1)
        while (childCount < stages.size) addView(StageRow(context))
        stages.forEachIndexed { index, stage ->
            (getChildAt(index) as StageRow).show(stage, run.progressOf(stage), isFirst = index == 0, isLast = index == stages.lastIndex)
        }
    }
}

private class StageRow(context: Context) : LinearLayout(context) {
    private val title = textView(context, R.style.Text_Body)
    private val note = textView(context, R.style.Text_Meta)
    private val node = TimelineNode(context)

    init {
        gravity = Gravity.CENTER_VERTICAL
        isFocusable = true
        minimumHeight = resources.getDimensionPixelSize(R.dimen.stage)
        addView(node, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.MATCH_PARENT))
        val texts = LinearLayout(context)
        texts.gravity = Gravity.CENTER_VERTICAL
        if (context.room < VERY_NARROW) {
            texts.orientation = VERTICAL
            texts.addView(title)
            texts.addView(note)
        } else {
            texts.addView(title, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(12) })
            texts.addView(note)
        }
        addView(texts, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(14) })
    }

    fun show(stage: Stage, progress: StageProgress, isFirst: Boolean, isLast: Boolean) {
        title.show(context.getString(stage.title))
        title.setTextColor(
            context.getColor(
                when (progress) {
                    StageProgress.CURRENT, StageProgress.STOPPED, StageProgress.FAILED -> R.color.text
                    StageProgress.DONE -> R.color.text_dim
                    StageProgress.SKIPPED, StageProgress.PENDING -> R.color.text_faint
                },
            ),
        )
        val text = when (progress) {
            StageProgress.SKIPPED -> R.string.stage_skipped
            StageProgress.STOPPED -> R.string.stage_stopped
            StageProgress.FAILED -> R.string.stage_failed
            else -> null
        }
        note.show(text?.let(context::getString))
        note.setTextColor(context.getColor(if (progress == StageProgress.FAILED) R.color.bad else R.color.text_faint))
        node.hasAbove = !isFirst
        node.hasBelow = !isLast
        node.show(lookOf(stage, progress))

        val state = when (progress) {
            StageProgress.DONE -> R.string.stage_done
            StageProgress.CURRENT -> R.string.stage_current
            StageProgress.PENDING -> R.string.stage_pending
            else -> text!!
        }
        val description = "${context.getString(stage.title)}, ${context.getString(state)}"
        if (contentDescription != description) contentDescription = description
    }

    /** Done is a check, a problem is the sign of the problem. Everything else has the stage's own icon. */
    private fun lookOf(stage: Stage, progress: StageProgress) = when (progress) {
        StageProgress.PENDING -> TimelineNode.Look(stage.icon, R.color.text_faint)
        StageProgress.SKIPPED -> TimelineNode.Look(stage.icon, R.color.graphite)
        StageProgress.CURRENT -> TimelineNode.Look(stage.icon, R.color.lavender, fill = R.color.lavender_deep, ring = R.color.lavender)
        StageProgress.DONE -> TimelineNode.Look(R.drawable.ic_check, R.color.good, fill = R.color.graphite, ring = null)
        StageProgress.STOPPED -> TimelineNode.Look(R.drawable.ic_warning, R.color.warning, ring = R.color.warning)
        StageProgress.FAILED -> TimelineNode.Look(R.drawable.ic_error, R.color.bad, ring = R.color.bad)
    }
}

/** What each stage stands for. */
internal val Stage.icon: Int
    get() = when (this) {
        Stage.PREPARING -> R.drawable.ic_list
        Stage.CONNECTING -> R.drawable.ic_server
        Stage.DOWNLOADING -> R.drawable.ic_download
        Stage.VERIFYING -> R.drawable.ic_verified
        Stage.BUILDING -> R.drawable.ic_layers
        Stage.CONFIRMING -> R.drawable.ic_phone
        Stage.COMPLETED -> R.drawable.ic_check_circle
    }
