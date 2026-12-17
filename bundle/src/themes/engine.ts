import { getThemeColors } from './palette'
import { DiscordThemes } from './types'
import type { ColorTables, SemanticColor, ThemeColors } from './palette'
import type { DiscordTheme, HexColor, Theme } from './types'

/**
 * Puts the colors of a theme into Discord's own color tables.
 *
 * Discord looks colors up there by itself, so its contrast, saturation and
 * see-through handling all keep working, and no code of Discord is replaced.
 */

/** The colors that differ from Discord's, for the parts of the app that aren't JavaScript. */
export interface NativeColors {
    semantic: Partial<Record<DiscordTheme, Record<string, HexColor>>>
    raw: Record<string, HexColor>
}

/** Semantic colors can only point to a raw color, so each changed one gets its own. */
const RawPrefix = 'VEYLCORD_'

export interface ThemeEngine {
    /** Shows a theme, or Discord's own colors with `null`. */
    apply(theme: Theme | null): void
    /** Everything that a theme changes. */
    getNativeColors(theme: Theme): NativeColors
    /** Colors of a theme that doesn't have to be shown. */
    preview(theme: Theme, names: readonly string[]): (HexColor | undefined)[]
}

export function createThemeEngine(tables: ColorTables): ThemeEngine {
    // Discord's own colors. Copied, as the tables are what changes.
    const originalRaw = { ...tables.raw }
    const original: ColorTables = {
        raw: originalRaw,
        semantic: Object.fromEntries(
            Object.entries(tables.semantic).map(([name, color]) => [
                name,
                { ...color },
            ]),
        ),
    }

    const changedRaw = new Set<string>()
    const changedSemantic = new Map<string, DiscordTheme>()

    function restore() {
        for (const name of changedRaw)
            if (Object.hasOwn(originalRaw, name))
                tables.raw[name] = originalRaw[name]!
            else delete tables.raw[name]

        for (const [name, base] of changedSemantic)
            tables.semantic[name]![base] = original.semantic[name]![base]

        changedRaw.clear()
        changedSemantic.clear()
    }

    const getThemedTables = ({ raw }: ThemeColors): ColorTables => ({
        raw: { ...originalRaw, ...raw },
        semantic: original.semantic,
    })

    function apply(theme: Theme | null) {
        // Before anything changes, so a theme that fails leaves the last one
        const colors = theme && getThemeColors(theme, original)

        restore()
        if (!theme || !colors) return

        for (const [name, hex] of Object.entries(colors.raw)) {
            changedRaw.add(name)
            tables.raw[name] = hex
        }

        const base = DiscordThemes[theme.base]
        for (const [name, hex] of Object.entries(colors.semantic)) {
            const raw = RawPrefix + name
            changedRaw.add(raw)
            tables.raw[raw] = hex

            changedSemantic.set(name, base)
            tables.semantic[name]![base] = { raw, opacity: getOpacity(hex) }
        }
    }

    return {
        apply,

        getNativeColors(theme) {
            const raw: Record<string, HexColor> = {}
            const changed = getThemeColors(theme, original)
            for (const [name, hex] of Object.entries(changed.raw))
                if (hex !== originalRaw[name]) raw[name] = hex

            const colors: NativeColors = { semantic: {}, raw }
            const themed = getThemedTables(changed)

            for (const base of Object.values(DiscordThemes)) {
                const semantic: Record<string, HexColor> = {}
                for (const name of Object.keys(original.semantic)) {
                    const own = resolve(original, name, base)
                    const color =
                        (base === DiscordThemes[theme.base] &&
                            changed.semantic[name]) ||
                        resolve(themed, name, base)

                    if (color !== undefined && color !== own)
                        semantic[name] = color
                }
                if (Object.keys(semantic).length)
                    colors.semantic[base] = semantic
            }

            return colors
        },

        preview(theme, names) {
            const changed = getThemeColors(theme, original)
            const themed = getThemedTables(changed)

            return names.map(
                name =>
                    changed.semantic[name] ??
                    resolve(themed, name, DiscordThemes[theme.base]),
            )
        },
    }
}

/** The same as Discord does for a color, without its accessibility settings. */
function resolve(
    tables: ColorTables,
    name: string,
    base: DiscordTheme,
): HexColor | undefined {
    const reference: { raw: string; opacity: number } | undefined = (
        tables.semantic[name] as SemanticColor | undefined
    )?.[base]
    const hex = reference && tables.raw[reference.raw]
    if (!hex) return
    if (reference.opacity >= 1) return hex

    const alpha = Math.round(reference.opacity * 255)
    return hex.slice(0, 7) + alpha.toString(16).padStart(2, '0')
}

const getOpacity = (hex: HexColor) =>
    hex.length > 7 ? Number.parseInt(hex.slice(7, 9), 16) / 255 : 1
