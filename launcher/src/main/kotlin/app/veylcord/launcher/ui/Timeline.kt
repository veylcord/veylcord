package app.veylcord.launcher.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.drawable.Drawable
import android.view.View
import app.veylcord.launcher.R

/**
 * The point of one entry in a list of things that happen after each other, such as the stages of an installation or
 * the commits of the Git log: an icon in a circle, and the line to the entries above and below.
 */
internal class TimelineNode(context: Context) : View(context) {
    /** How the circle looks. */
    class Look(
        val icon: Int,
        val iconColor: Int,
        /** The circle's surface, or null for none. */
        val fill: Int? = null,
        /** The circle's edge, or null for none. */
        val ring: Int? = R.color.line,
        /** Without a circle at all, only the line goes through. */
        val hasCircle: Boolean = true,
    )

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = dp(1f) }
    private var look: Look? = null
    private var icon: Drawable? = null

    var hasAbove = false
        set(value) {
            field = value
            invalidate()
        }

    var hasBelow = false
        set(value) {
            field = value
            invalidate()
        }

    /** Where the middle of the circle is, from the top. Null is the middle of the view. */
    var center: Int? = null
        set(value) {
            field = value
            invalidate()
        }

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    fun show(look: Look) {
        if (look.icon != this.look?.icon) icon = context.getDrawable(look.icon)!!.mutate()
        this.look = look
        icon?.setTint(context.getColor(look.iconColor))
        invalidate()
    }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) =
        setMeasuredDimension(dp(SIZE), getDefaultSize(dp(SIZE), heightSpec))

    override fun onDraw(canvas: Canvas) {
        val look = look ?: return
        val x = width / 2f
        val y = (center ?: (height / 2)).toFloat()
        val radius = dp(SIZE / 2f)
        val space = if (look.hasCircle) radius + dp(GAP) else 0f
        paint.style = Paint.Style.STROKE
        paint.color = context.getColor(R.color.line)
        if (hasAbove) canvas.drawLine(x, 0f, x, y - space, paint)
        if (hasBelow) canvas.drawLine(x, y + space, x, height.toFloat(), paint)
        if (!look.hasCircle) return

        look.fill?.let {
            paint.style = Paint.Style.FILL
            paint.color = context.getColor(it)
            canvas.drawCircle(x, y, radius, paint)
        }
        look.ring?.let {
            paint.style = Paint.Style.STROKE
            paint.color = context.getColor(it)
            canvas.drawCircle(x, y, radius - paint.strokeWidth / 2, paint)
        }
        val icon = icon ?: return
        val half = dp(ICON) / 2
        icon.setBounds((x - half).toInt(), (y - half).toInt(), (x + half).toInt(), (y + half).toInt())
        icon.draw(canvas)
    }

    companion object {
        /** The width, and the circle's size, in dp. */
        const val SIZE = 26
        private const val ICON = 14
        private const val GAP = 3
    }
}
