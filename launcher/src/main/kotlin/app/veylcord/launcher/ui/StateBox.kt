package app.veylcord.launcher.ui

import android.content.Context
import android.util.AttributeSet
import android.view.Gravity
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import app.veylcord.launcher.R

/** What a page says while there is nothing to show: because it's loading, empty, or didn't work. */
internal class StateBox(context: Context, attributes: AttributeSet?) : LinearLayout(context, attributes) {
    private val icon = ImageView(context)
    private val progress = ProgressLine(context, null)
    private val title: TextView = textView(context, R.style.Text_Section)
    private val body: TextView = textView(context, R.style.Text_Body)
    private val action = Button(context, null, 0, R.style.Button)

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        val page = resources.getDimensionPixelSize(R.dimen.page)
        setPadding(page, dp(40), page, dp(40))
        icon.setBackgroundResource(R.drawable.circle)
        icon.scaleType = ImageView.ScaleType.CENTER
        icon.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        addView(icon, LayoutParams(dp(52), dp(52)).apply { bottomMargin = dp(16) })
        addView(progress, LayoutParams(dp(120), LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(20) })
        for (text in listOf(title, body)) text.gravity = Gravity.CENTER
        title.accessibilityLiveRegion = ACCESSIBILITY_LIVE_REGION_POLITE
        addView(title)
        addView(body, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(6) })
        addView(action, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(20) })
    }

    /** Something goes on. */
    fun loading(title: Int) = show(null, title, null)

    /** [iconColor] says how bad it is. Without [actionText], there is no button. */
    fun show(icon: Int?, title: Int, body: CharSequence?, iconColor: Int = R.color.text_dim, actionText: Int? = null, onAction: () -> Unit = {}) {
        isVisible = true
        this.icon.isVisible = icon != null
        progress.isVisible = icon == null
        progress.show(null)
        if (icon != null) {
            val drawable = context.getDrawable(icon)!!.mutate()
            drawable.setTint(context.getColor(iconColor))
            this.icon.setImageDrawable(drawable)
        }
        this.title.change(context.getString(title))
        this.body.show(body)
        action.isVisible = actionText != null
        if (actionText != null) {
            action.setText(actionText)
            action.setOnClickListener { onAction() }
        }
    }
}
