package app.veylcord.launcher.ui

import android.view.View
import android.widget.ImageButton
import android.widget.ScrollView
import android.widget.TextView
import app.veylcord.launcher.R

/** The way back, the title of the page once its large one has scrolled away, and maybe one action for the page. */
internal class TopBar(root: View, onBack: () -> Unit) {
    private val title: TextView = root.findViewById(R.id.bar_title)
    private val action: ImageButton = root.findViewById(R.id.bar_action)
    private var isShowing = false

    /** For pages that do something while they scroll. */
    var onScroll: (() -> Unit)? = null

    init {
        root.findViewById<View>(R.id.back).setOnClickListener { onBack() }
        root.findViewById<TextView>(R.id.page_title)?.let { page ->
            title.text = page.text
            root.findViewById<ScrollView>(R.id.scroll).setOnScrollChangeListener { _, _, y, _, _ ->
                show(y > page.bottom - page.lineHeight / 2)
                onScroll?.invoke()
            }
        }
    }

    /** Shows a button with [icon] at the end. */
    fun action(icon: Int, description: Int, onClick: () -> Unit): ImageButton = action.apply {
        setImageResource(icon)
        contentDescription = context.getString(description)
        visibility = View.VISIBLE
        setOnClickListener { onClick() }
    }

    private fun show(isShowing: Boolean) {
        if (isShowing == this.isShowing) return
        this.isShowing = isShowing
        val alpha = if (isShowing) 1f else 0f
        if (Motion.isOn) title.animate().alpha(alpha).setDuration(140) else title.alpha = alpha
    }
}
