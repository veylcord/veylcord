package app.veylcord.xposed.themes

import app.veylcord.xposed.VeylcordJson
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.io.File
import java.io.IOException

/** Names of color resources with their new colors, as ARGB. */
internal typealias ThemeColors = Map<String, Int>

/**
 * What the bundle sends for a theme. Colors are `#rrggbb` or `#rrggbbaa`.
 *
 * See `sendNativeColors` in `bundle/src/themes/store.ts`.
 */
@Serializable
private data class ThemeSelection(val values: Values) {
    @Serializable
    data class Values(
        val semantic: Map<DiscordTheme, Map<String, String>> = emptyMap(),
        val raw: Map<String, String> = emptyMap(),
    )
}

/** The themes of Discord, which have other names in its JavaScript than in its resources. */
@Serializable
private enum class DiscordTheme(val resourceSuffix: String) {
    @SerialName("light")
    LIGHT("_light"),

    @SerialName("dark")
    ASH("_ash"),

    @SerialName("darker")
    DARK("_dark"),

    @SerialName("midnight")
    ONYX("_onyx"),
}

/** Reads the colors of a theme. Throws if it isn't one. */
internal fun parseThemeColors(selection: String): ThemeColors {
    val (semantic, raw) = VeylcordJson.decodeFromString<ThemeSelection>(selection).values

    return buildMap {
        for ((name, color) in raw) put(name.lowercase(), parseHexColor(color))
        for ((theme, colors) in semantic)
            for ((name, color) in colors) put(name.lowercase() + theme.resourceSuffix, parseHexColor(color))
    }
}

/** Turns `#rrggbb` or `#rrggbbaa` into ARGB. */
internal fun parseHexColor(hex: String): Int {
    val digits = hex.removePrefix("#")
    require(hex.startsWith('#') && digits.length in setOf(6, 8)) { "Not a color: $hex" }

    val value = digits.toLong(16)
    val argb = if (digits.length == 6) 0xFF000000L or value else (value ushr 8) or ((value and 0xFF) shl 24)
    return argb.toInt()
}

/**
 * Keeps the colors for the next start, where they are needed before the bundle runs.
 *
 * One line per color, as this is read on every start and JSON would take longer.
 */
internal class ThemeColorsFile(private val file: File) {
    /** Returns nothing if there is no theme or the file is broken. */
    fun read(): ThemeColors {
        val lines = try {
            file.readLines()
        } catch (_: IOException) {
            return emptyMap()
        }
        if (lines.firstOrNull() != HEADER) return emptyMap()

        return buildMap {
            for (line in lines.drop(1)) {
                val name = line.substringBefore(' ')
                val color = line.substringAfter(' ', "").toLongOrNull(16) ?: return emptyMap()
                put(name, color.toInt())
            }
        }
    }

    fun write(colors: ThemeColors) {
        if (colors.isEmpty()) {
            if (file.exists() && !file.delete()) throw IOException("Could not delete $file")
            return
        }

        file.parentFile?.mkdirs()
        val temporary = File("$file.tmp")
        temporary.writeText(
            buildString {
                append(HEADER)
                for ((name, color) in colors) append('\n').append(name).append(' ').append(color.toUInt().toString(16))
            }
        )
        if (!temporary.renameTo(file)) throw IOException("Could not replace $file")
    }

    private companion object {
        const val HEADER = "veylcord-colors 1"
    }
}

/** Colors by resource ID. Never changes, so every thread can read it without waiting. */
internal class ColorTable(colors: Map<Int, Int>) {
    private val ids = colors.keys.toIntArray().apply { sort() }
    private val values = IntArray(ids.size) { colors.getValue(ids[it]) }

    val size get() = ids.size

    inline fun find(id: Int, onFound: (color: Int) -> Unit) {
        val index = indexOf(id)
        if (index >= 0) onFound(colorAt(index))
    }

    fun indexOf(id: Int) = ids.binarySearch(id)
    fun colorAt(index: Int) = values[index]
}
