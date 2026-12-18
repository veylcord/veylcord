package app.veylcord.launcher.ui

import android.content.Context
import android.util.AttributeSet
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import app.veylcord.launcher.R

/**
 * Each part that has a version of its own: what is on the phone, and in one quiet line, whether there is something
 * newer. The line says only what the launcher knows, so it's "not checked" until a look at the server.
 */
internal class VersionTable(context: Context, attributes: AttributeSet?) : LinearLayout(context, attributes) {
    enum class Status {
        CURRENT,
        UPDATE,
        CHECKING,
        FAILED,

        /** The launcher hasn't looked since it started. */
        UNKNOWN,

        /** It isn't installed. */
        MISSING,

        /** The launcher was built without a place to look for updates. */
        OFFLINE,
    }

    data class Entry(val name: Int, val icon: Int, val installed: String?, val newest: String?, val status: Status)

    private var shown = emptyList<Entry>()

    init {
        orientation = VERTICAL
    }

    fun show(entries: List<Entry>) {
        if (entries == shown) return
        shown = entries
        removeAllViews()
        entries.forEachIndexed { index, entry ->
            if (index > 0) {
                addView(View(context).apply { setBackgroundColor(context.getColor(R.color.line)) },
                    LayoutParams(LayoutParams.MATCH_PARENT, dp(1)).apply { marginStart = dp(KEYLINE) })
            }
            addView(row(entry))
        }
    }

    private fun row(entry: Entry): View {
        val row = Row(context)
        row.isFocusable = true
        row.contentDescription = describe(entry)
        row.addView(iconView(context, entry.icon))

        val texts = LinearLayout(context)
        texts.orientation = VERTICAL
        texts.addView(textView(context, R.style.Text_Row).apply { setText(entry.name) })
        val status = StatusView(context, null)
        val (text, tone, icon) = statusOf(entry)
        status.show(text, tone, isWorking = entry.status == Status.CHECKING, icon = icon)
        texts.addView(status, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(2) })
        row.addView(texts)

        val version: TextView = textView(context, R.style.Text_Value_Live)
        version.text = entry.installed ?: NONE
        version.setTextColor(context.getColor(if (entry.installed == null) R.color.text_faint else R.color.text))
        row.addView(version)
        return row
    }

    /**
     * The icon, the name with its status below it, and the version at the end. If the version leaves the status too
     * little room to keep its words whole, the version goes below the status.
     */
    private class Row(context: Context) : ViewGroup(context) {
        private val gap = dp(GAP)
        private var isStacked = false

        init {
            minimumHeight = dp(ROW)
            setPadding(0, dp(10), 0, dp(10))
        }

        override fun onMeasure(widthSpec: Int, heightSpec: Int) {
            val icon = getChildAt(0)
            val texts = getChildAt(1) as ViewGroup
            val version = getChildAt(2)
            val width = MeasureSpec.getSize(widthSpec)
            val room = width - paddingLeft - paddingRight - dp(KEYLINE)
            val unbound = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
            val size = MeasureSpec.makeMeasureSpec(dp(ICON), MeasureSpec.EXACTLY)
            icon.measure(size, size)
            version.measure(unbound, unbound)
            // The least the texts need without breaking a word
            val least = (0 until texts.childCount).map(texts::getChildAt).filterIsInstance<TextView>().maxOf { text ->
                val widest = text.text.split(' ', '\u00A0').maxOf { text.paint.measureText(it) }
                text.totalPaddingStart + widest.toInt() + text.totalPaddingEnd + 1
            }
            isStacked = least + gap + version.measuredWidth > room
            val most = MeasureSpec.makeMeasureSpec(room, MeasureSpec.AT_MOST)
            val content = if (isStacked) {
                texts.measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.EXACTLY), unbound)
                version.measure(most, unbound)
                texts.measuredHeight + dp(4) + version.measuredHeight
            } else {
                texts.measure(MeasureSpec.makeMeasureSpec(room - gap - version.measuredWidth, MeasureSpec.EXACTLY), unbound)
                maxOf(texts.measuredHeight, version.measuredHeight)
            }
            setMeasuredDimension(width, maxOf(minimumHeight, content + paddingTop + paddingBottom, icon.measuredHeight))
        }

        override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
            val icon = getChildAt(0)
            val texts = getChildAt(1) as ViewGroup
            val version = getChildAt(2)
            fun place(view: View, start: Int, y: Int) {
                val x = if (layoutDirection == LAYOUT_DIRECTION_RTL) width - start - view.measuredWidth else start
                view.layout(x, y, x + view.measuredWidth, y + view.measuredHeight)
            }
            fun middle(view: View) = (height - view.measuredHeight) / 2
            val start = paddingStart + dp(KEYLINE)
            if (isStacked) {
                val y = (height - texts.measuredHeight - dp(4) - version.measuredHeight) / 2
                place(texts, start, y)
                place(version, start, y + texts.measuredHeight + dp(4))
                // In line with the name
                place(icon, paddingStart, y + (texts.getChildAt(0).measuredHeight - icon.measuredHeight) / 2)
            } else {
                place(icon, paddingStart, middle(icon))
                place(texts, start, middle(texts))
                place(version, width - paddingEnd - version.measuredWidth, middle(version))
            }
        }
    }

    private fun statusOf(entry: Entry): Triple<String, Tone, Int?> = when (entry.status) {
        Status.CURRENT -> Triple(context.getString(R.string.version_current), Tone.GOOD, R.drawable.ic_check_circle)
        Status.UPDATE -> Triple(context.getString(R.string.version_update, entry.newest), Tone.ACCENT, R.drawable.ic_arrow_up)
        Status.CHECKING -> Triple(context.getString(R.string.version_checking), Tone.ACCENT, null)
        Status.FAILED -> Triple(context.getString(R.string.version_failed), Tone.WARNING, R.drawable.ic_warning)
        Status.UNKNOWN -> Triple(context.getString(R.string.version_unchecked), Tone.QUIET, null)
        Status.OFFLINE -> Triple(context.getString(R.string.version_offline), Tone.QUIET, null)
        Status.MISSING -> Triple(
            entry.newest?.let { context.getString(R.string.version_missing_newest, it) }
                ?: context.getString(R.string.version_missing),
            Tone.QUIET,
            null,
        )
    }

    private fun describe(entry: Entry): String = context.getString(
        R.string.version_description,
        context.getString(entry.name),
        entry.installed ?: context.getString(R.string.version_none),
        statusOf(entry).first,
    )

    private companion object {
        const val NONE = "–"
        const val ROW = 60
        const val ICON = 20
        const val KEYLINE = 36
        const val GAP = 12
    }
}
