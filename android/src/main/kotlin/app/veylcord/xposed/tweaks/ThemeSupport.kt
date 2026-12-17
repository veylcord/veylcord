package app.veylcord.xposed.tweaks

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Resources
import android.content.res.TypedArray
import app.veylcord.bridge.asDelegate
import app.veylcord.plugins.PluginStatesStore
import app.veylcord.xposed.VeylcordConstants
import app.veylcord.xposed.api.registerNativeMethod
import app.veylcord.xposed.hook
import app.veylcord.xposed.method
import app.veylcord.xposed.themes.ColorTable
import app.veylcord.xposed.themes.ThemeColors
import app.veylcord.xposed.themes.ThemeColorsFile
import app.veylcord.xposed.themes.parseThemeColors
import app.veylcord.xposed.tweak
import app.veylcord.xposed.tweaks.plugins.pluginPaths
import java.io.File

@Volatile
private var colorTable = ColorTable(emptyMap())

private var hooked = false

/**
 * Gives the colors of a theme to the parts of Discord that aren't JavaScript, such as the chat.
 *
 * They take their colors from the resources of the app. The bundle makes the colors, see `docs/themes.md`.
 */
val themeSupport by tweak {
    val file = ThemeColorsFile(File(appInfo.dataDir, "${VeylcordConstants.FILES_DIR}/theme-colors.txt"))

    PluginStatesStore.ensureLoaded(pluginPaths(appInfo.dataDir))
    // Recovery mode has to look like Discord, whatever the theme is
    val recovery = PluginStatesStore.isDefaultsBoot

    withAppContext { context ->
        var current = file.read()

        fun show(colors: ThemeColors) {
            if (recovery) return

            colorTable = colors.toColorTable(context)
            // Without a theme, Discord stays untouched
            if (colorTable.size > 0 && !hooked) {
                hooked = true
                hookResourceColors()
            }
        }

        show(current)

        registerNativeMethod("veylcord.themes.setColors") { args ->
            val selection by args.asDelegate().stringOrNull()

            val colors = selection?.let(::parseThemeColors).orEmpty()
                .filterKeys { context.getColorId(it) != 0 }
            // The bundle also sends them on every start
            if (colors != current) {
                file.write(colors)
                current = colors
                show(colors)
                log.i("Theme colors changed (${colors.size})")
            }
            null
        }
    }
}

private fun ThemeColors.toColorTable(context: Context) =
    ColorTable(mapKeys { (name) -> context.getColorId(name) } - 0)

/** 0 if this version of Discord doesn't have the color. */
private fun Context.getColorId(name: String) =
    resources.getIdentifier(name, "color", VeylcordConstants.TARGET_PACKAGE)

private fun hookResourceColors() {
    Resources::class.java.method("getColor", Int::class.java, Resources.Theme::class.java).hook {
        before {
            colorTable.find(args[0] as Int) { result = it }
        }
    }

    Resources::class.java.method("getColorStateList", Int::class.java, Resources.Theme::class.java).hook {
        before {
            colorTable.find(args[0] as Int) { result = ColorStateList.valueOf(it) }
        }
    }

    // Colors in layouts and styles
    TypedArray::class.java.method("getColor", Int::class.java, Int::class.java).hook {
        before {
            val id = (thisObject as TypedArray).getResourceId(args[0] as Int, 0)
            colorTable.find(id) { result = it }
        }
    }
}
