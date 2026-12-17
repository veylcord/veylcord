import { getContrast, toHex, toOklab } from './oklab'
import { DiscordThemes } from './types'
import type { Oklab } from './oklab'
import type { HexColor, Theme } from './types'

/**
 * Makes all colors of a theme from its palette.
 *
 * Nearly every color of Discord points to a scale of grays or of blurple.
 * This moves both scales to the colors of the theme, so everything that belongs together stays together.
 */

export interface SemanticColor {
    category?: string
    [theme: string]: { raw: string; opacity: number } | any
}

export interface ColorTables {
    semantic: Record<string, SemanticColor>
    raw: Record<string, HexColor>
}

export interface ThemeColors {
    semantic: Record<string, HexColor>
    raw: Record<string, HexColor>
}

const GrayPattern = /^(NEUTRAL|PRIMARY|PLUM|OPACITY)_\d+$/
const AccentPattern = /^(BLURPLE|BRAND|OPACITY_BLURPLE)_\d+$/

// Where the colors of the palette are in Discord's scales
const BackgroundColor = 'BACKGROUND_BASE_LOWER'
const TextColor = 'TEXT_DEFAULT'
const AccentColor = 'CONTROL_PRIMARY_BACKGROUND_DEFAULT'

/** White text and icons on the accent color. */
const OnAccentColors = [
    'BADGE_PRIMARY_TEXT',
    'CHAT_INPUT_SEND_BUTTON_ICON_ACTIVE_TINT',
    'CHECKBOX_ICON_ACTIVE',
    'CONTROL_PRIMARY_TEXT_DEFAULT',
    'MOBILE_VOICE_MESSAGE_RECORDING_LOCK_ICON_ACTIVE',
]

/** Below this, white is hard to see on the accent color. Blurple has 4.6. */
const MinOnAccentContrast = 2.6
const DarkOnAccent = '#16161a'

/** Text only gets a hint of the background, so it stays easy to read. */
const TextTint = 0.4

/** Every color that a theme changes. `tables` has to have Discord's own colors. */
export function getThemeColors(theme: Theme, tables: ColorTables): ThemeColors {
    const colors: ThemeColors = { semantic: {}, raw: {} }

    const base = DiscordThemes[theme.base]
    const find = (name: string): Oklab | undefined => {
        const hex = tables.raw[tables.semantic[name]?.[base]?.raw]
        return hex === undefined ? undefined : toOklab(hex)
    }

    const { background, text, accent } = theme.palette ?? {}

    const ownBackground = find(BackgroundColor)
    const ownText = find(TextColor)
    if ((background || text) && ownBackground && ownText) {
        const newBackground = background ? toOklab(background) : ownBackground
        const newText = text
            ? toOklab(text)
            : tint(ownText, newBackground, TextTint)

        moveScale(tables, GrayPattern, colors.raw, color =>
            moveGray(
                color,
                { background: ownBackground, text: ownText },
                { background: newBackground, text: newText },
            ),
        )
    }

    if (accent) {
        const from = find(AccentColor)
        if (from) {
            const to = toOklab(accent)
            moveScale(tables, AccentPattern, colors.raw, color =>
                moveAccent(color, from, to),
            )
        }

        if (getContrast('#ffffff', accent) < MinOnAccentContrast)
            for (const name of OnAccentColors)
                if (tables.semantic[name]) colors.semantic[name] = DarkOnAccent
    }

    // Other versions of Discord can have other colors, so unknown names are fine
    for (const [name, hex] of Object.entries(theme.raw ?? {}))
        if (Object.hasOwn(tables.raw, name)) colors.raw[name] = hex
    for (const [name, hex] of Object.entries(theme.colors ?? {}))
        if (Object.hasOwn(tables.semantic, name)) colors.semantic[name] = hex

    return colors
}

function moveScale(
    tables: ColorTables,
    pattern: RegExp,
    colors: Record<string, HexColor>,
    move: (color: Oklab) => Oklab,
) {
    for (const [name, hex] of Object.entries(tables.raw))
        if (pattern.test(name))
            // Keeps how see-through it is
            colors[name] = toHex(move(toOklab(hex))) + hex.slice(7)
}

interface Anchors {
    background: Oklab
    text: Oklab
}

function moveGray({ l }: Oklab, from: Anchors, to: Anchors): Oklab {
    const black = { l: 0, a: 0, b: 0 }
    const white = { l: 1, a: 0, b: 0 }

    const anchors: [from: number, to: Oklab][] = [
        [from.background.l, to.background],
        [from.text.l, to.text],
    ]
    anchors.sort(([a], [b]) => a - b)

    // Onyx has black as its background, so there is nothing below it
    if (anchors[0]![0] > 0.01) anchors.unshift([0, black])
    if (anchors.at(-1)![0] < 0.999) anchors.push([1, white])

    let i = 1
    while (i < anchors.length - 1 && l > anchors[i]![0]) i++

    const [start, startColor] = anchors[i - 1]!
    const [end, endColor] = anchors[i]!

    return mix(startColor, endColor, (l - start) / (end - start))
}

function moveAccent(color: Oklab, from: Oklab, to: Oklab): Oklab {
    const l =
        color.l <= from.l
            ? (color.l / from.l) * to.l
            : 1 - ((1 - color.l) / (1 - from.l)) * (1 - to.l)

    const strength = getChroma(color) / getChroma(from)
    return { l, a: to.a * strength, b: to.b * strength }
}

const getChroma = ({ a, b }: Oklab) => Math.hypot(a, b)

const tint = ({ l }: Oklab, { a, b }: Oklab, amount: number): Oklab => ({
    l,
    a: a * amount,
    b: b * amount,
})

const mix = (from: Oklab, to: Oklab, amount: number): Oklab => ({
    l: from.l + (to.l - from.l) * amount,
    a: from.a + (to.a - from.a) * amount,
    b: from.b + (to.b - from.b) * amount,
})
