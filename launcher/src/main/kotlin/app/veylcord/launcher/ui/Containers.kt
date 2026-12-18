package app.veylcord.launcher.ui

import android.content.Context
import android.util.AttributeSet
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import app.veylcord.launcher.R
import kotlin.math.max
import kotlin.math.min

/** A list from top to bottom that stays narrow enough to read on a wide screen. */
internal class Column(context: Context, attributes: AttributeSet?) : LinearLayout(context, attributes) {
    private val widest = resources.getDimensionPixelSize(R.dimen.content_width)

    init {
        orientation = VERTICAL
    }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val width = min(MeasureSpec.getSize(widthSpec), widest)
        super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), heightSpec)
    }
}

/**
 * The buttons at the bottom of a screen, the most important one first.
 * That one gets the place at the end and all the space that's left. If they don't fit next to each other,
 * they go below each other.
 */
internal class ButtonBar(context: Context, attributes: AttributeSet?) : ViewGroup(context, attributes) {
    private val gap = dp(12)
    private val widest = resources.getDimensionPixelSize(R.dimen.content_width)
    private var isStacked = false

    private val buttons get() = (0 until childCount).map(::getChildAt).filter { it.visibility != GONE }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val width = min(MeasureSpec.getSize(widthSpec), widest)
        val inner = width - paddingLeft - paddingRight
        val unbound = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val buttons = buttons
        buttons.forEach { it.measure(unbound, unbound) }
        val wanted = buttons.sumOf { it.measuredWidth } + gap * max(0, buttons.size - 1)
        isStacked = wanted > inner

        val others = buttons.drop(1).sumOf { it.measuredWidth + gap }
        buttons.forEachIndexed { index, button ->
            val own = if (isStacked) inner else if (index == 0) inner - others else button.measuredWidth
            button.measure(MeasureSpec.makeMeasureSpec(own, MeasureSpec.EXACTLY), unbound)
        }
        val height = when {
            buttons.isEmpty() -> 0
            isStacked -> buttons.sumOf { it.measuredHeight } + gap * (buttons.size - 1)
            else -> {
                val tallest = buttons.maxOf { it.measuredHeight }
                val exact = MeasureSpec.makeMeasureSpec(tallest, MeasureSpec.EXACTLY)
                buttons.forEach { it.measure(MeasureSpec.makeMeasureSpec(it.measuredWidth, MeasureSpec.EXACTLY), exact) }
                tallest
            }
        }
        setMeasuredDimension(width, if (buttons.isEmpty()) 0 else height + paddingTop + paddingBottom)
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        var y = paddingTop
        var x = width - paddingRight
        for (button in buttons) {
            val start = if (isStacked) paddingLeft else x - button.measuredWidth
            // The other way round in languages that are read from right to left.
            val place = if (isRightToLeft && !isStacked) width - start - button.measuredWidth else start
            button.layout(place, y, place + button.measuredWidth, y + button.measuredHeight)
            if (isStacked) y += button.measuredHeight + gap else x -= button.measuredWidth + gap
        }
    }

    private val isRightToLeft get() = layoutDirection == View.LAYOUT_DIRECTION_RTL
}

/**
 * Things next to each other from the start, [gap] apart, or below each other if they don't fit, [stackGap] apart.
 */
internal class Wrap(context: Context, attributes: AttributeSet?, private val gap: Int, private val stackGap: Int) :
    ViewGroup(context, attributes) {
    constructor(context: Context, gap: Int) : this(context, null, gap, 0)

    /** As numbers side by side, from a layout. */
    constructor(context: Context, attributes: AttributeSet?) :
        this(context, attributes, (32 * context.resources.displayMetrics.density).toInt(), (10 * context.resources.displayMetrics.density).toInt())

    private var isStacked = false

    private val shown get() = (0 until childCount).map(::getChildAt).filter { it.visibility != GONE }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val width = MeasureSpec.getSize(widthSpec)
        val inner = width - paddingLeft - paddingRight
        val unbound = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val views = shown
        views.forEach { it.measure(unbound, unbound) }
        isStacked = views.sumOf { it.measuredWidth } + gap * max(0, views.size - 1) > inner
        if (isStacked) views.forEach { it.measure(MeasureSpec.makeMeasureSpec(inner, MeasureSpec.AT_MOST), unbound) }
        val content = when {
            views.isEmpty() -> 0
            isStacked -> views.sumOf { it.measuredHeight } + stackGap * (views.size - 1)
            else -> views.maxOf { it.measuredHeight }
        }
        setMeasuredDimension(width, content + paddingTop + paddingBottom)
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        var x = paddingStart
        var y = paddingTop
        for (view in shown) {
            val start = if (isStacked) paddingStart else x
            val place = if (layoutDirection == View.LAYOUT_DIRECTION_RTL) width - start - view.measuredWidth else start
            view.layout(place, y, place + view.measuredWidth, y + view.measuredHeight)
            if (isStacked) y += view.measuredHeight + stackGap else x += view.measuredWidth + gap
        }
    }
}

/**
 * A name with its value after it, in a column of names that are all [nameWidth] wide.
 * The value goes below the name if a part of it that can't be broken doesn't fit next to it.
 */
internal class NamedValue(context: Context, private val nameWidth: Int) : LinearLayout(context) {
    private val nameBeside = LayoutParams(nameWidth, LayoutParams.WRAP_CONTENT)
    private val valueBeside = LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f)
    private val nameAbove = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
    private val valueBelow = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val value = getChildAt(1) as android.widget.TextView
        val room = MeasureSpec.getSize(widthSpec) - paddingLeft - paddingRight - nameWidth
        var widest = 0f
        var start = 0
        val text = value.text
        for (index in 0..text.length) {
            if (index < text.length && text[index] != ' ' && text[index] != '\u200B' && text[index] != '\n') continue
            widest = max(widest, value.paint.measureText(text, start, index))
            start = index + 1
        }
        val stack = widest > room
        if (stack != (orientation == VERTICAL)) {
            orientation = if (stack) VERTICAL else HORIZONTAL
            getChildAt(0).layoutParams = if (stack) nameAbove else nameBeside
            value.layoutParams = if (stack) valueBelow else valueBeside
        }
        super.onMeasure(widthSpec, heightSpec)
    }
}
