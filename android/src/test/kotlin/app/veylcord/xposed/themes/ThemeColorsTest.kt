package app.veylcord.xposed.themes

import java.io.File
import kotlin.io.path.createTempDirectory
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFails
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ThemeColorsTest {
    private val directory = createTempDirectory("theme-colors").toFile()
    private val file = File(directory, "veylcord/theme-colors.txt")
    private val colorsFile = ThemeColorsFile(file)

    @AfterTest
    fun cleanUp() {
        directory.deleteRecursively()
    }

    @Test
    fun `names colors like the resources of Discord`() {
        val colors = parseThemeColors(
            """
            {
              "plugin": "veylcord", "group": "themes", "theme": "deep-sea",
              "values": {
                "semantic": {
                  "darker": { "CARD_BACKGROUND_DEFAULT": "#172530" },
                  "dark": { "CARD_BACKGROUND_DEFAULT": "#010203" },
                  "light": { "CARD_BACKGROUND_DEFAULT": "#ffffff" },
                  "midnight": { "CARD_BACKGROUND_DEFAULT": "#00000080" }
                },
                "raw": { "NEUTRAL_86": "#0c1b26" }
              }
            }
            """
        )

        assertEquals(
            mapOf(
                "neutral_86" to 0xFF0C1B26.toInt(),
                "card_background_default_dark" to 0xFF172530.toInt(),
                "card_background_default_ash" to 0xFF010203.toInt(),
                "card_background_default_light" to 0xFFFFFFFF.toInt(),
                "card_background_default_onyx" to 0x80000000.toInt(),
            ),
            colors,
        )
    }

    @Test
    fun `reads a theme without changes`() {
        assertEquals(emptyMap(), parseThemeColors("""{ "values": {} }"""))
    }

    @Test
    fun `rejects what is not a theme`() {
        for (text in listOf(
            "", "[]", "{}",
            """{ "values": { "raw": { "NEUTRAL_1": "red" } } }""",
            """{ "values": { "raw": { "NEUTRAL_1": "#fff" } } }""",
            """{ "values": { "raw": { "NEUTRAL_1": "#gggggg" } } }""",
            """{ "values": { "semantic": { "pink": {} } } }""",
        )) assertFails(text) { parseThemeColors(text) }
    }

    @Test
    fun `moves the alpha to the front`() {
        assertEquals(0xFF123456.toInt(), parseHexColor("#123456"))
        assertEquals(0x1F97979F, parseHexColor("#97979f1f"))
        assertEquals(0xFFFFFFFF.toInt(), parseHexColor("#ffffffff"))
    }

    @Test
    fun `keeps the colors for the next start`() {
        val colors = mapOf("neutral_86" to 0xFF0C1B26.toInt(), "black" to 0x00000000, "opacity_12" to 0x1F97979F)
        colorsFile.write(colors)

        assertEquals(colors, ThemeColorsFile(file).read())
        assertEquals(listOf(file), file.parentFile!!.listFiles()?.toList())
    }

    @Test
    fun `removes the file without a theme`() {
        colorsFile.write(mapOf("neutral_86" to 1))
        colorsFile.write(emptyMap())
        colorsFile.write(emptyMap())

        assertFalse(file.exists())
        assertEquals(emptyMap(), colorsFile.read())
    }

    @Test
    fun `ignores a broken file`() {
        file.parentFile!!.mkdirs()
        for (text in listOf("", "neutral_86 ff0c1b26", "veylcord-colors 2\nneutral_86 1", "veylcord-colors 1\nneutral_86")) {
            file.writeText(text)
            assertEquals(emptyMap(), colorsFile.read(), text)
        }
    }

    @Test
    fun `finds colors by ID`() {
        val table = ColorTable(mapOf(0x7F060300 to 3, 0x7F060001 to 1, 0x7F060020 to 2))
        val find = { id: Int -> buildList { table.find(id) { add(it) } } }

        assertEquals(listOf(1), find(0x7F060001))
        assertEquals(listOf(2), find(0x7F060020))
        assertEquals(listOf(3), find(0x7F060300))
        for (id in listOf(0, 1, -1, 0x7F060002, Int.MAX_VALUE)) assertTrue(find(id).isEmpty())
        assertTrue(buildList { ColorTable(emptyMap()).find(0) { add(it) } }.isEmpty())
    }
}
