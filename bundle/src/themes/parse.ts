import { DiscordThemes } from './types'
import type { HexColor, Theme, ThemeBase, ThemePalette } from './types'

export const ThemeFormat = 1

/** More than any real theme needs. Keeps pasted text from freezing the app. */
export const MaxThemeLength = 100_000

const IdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/
const VersionPattern = /^\d{1,4}(\.\d{1,4}){0,2}$/
const ColorNamePattern = /^[A-Z][A-Z0-9_]{0,79}$/
const HexPattern = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

const PaletteKeys = ['background', 'text', 'accent'] as const

/** Why something is not a theme. The message is for the person who added it. */
export class ThemeError extends Error {
    override name = 'ThemeError'
}

/** Reads a theme from its JSON text. */
export function parseThemeText(text: string): Theme {
    // People often share code in a code block
    const json = text
        .trim()
        .replace(/^```[a-z]*\s*/i, '')
        .replace(/```$/, '')
        .trim()

    if (!json) throw new ThemeError('There is no theme in the text.')
    if (json.length > MaxThemeLength)
        throw new ThemeError('The text is too long for a theme.')

    let value: unknown
    try {
        value = JSON.parse(json)
    } catch {
        throw new ThemeError('This is not a theme. A theme is JSON text.')
    }

    return parseTheme(value)
}

/** Checks a theme, and returns a copy with only what Veylcord knows. */
export function parseTheme(value: unknown): Theme {
    if (!isRecord(value)) throw new ThemeError('A theme has to be an object.')

    if (value.format !== ThemeFormat)
        throw new ThemeError(
            typeof value.format === 'number' && value.format > ThemeFormat
                ? 'This theme needs a newer version of Veylcord.'
                : `"format" has to be ${ThemeFormat}.`,
        )

    const id = readText(value, 'id', 40)
    if (!IdPattern.test(id))
        throw new ThemeError(
            '"id" can only have lowercase letters, numbers, and single dashes.',
        )

    const version = value.version === undefined ? '1.0.0' : value.version
    if (typeof version !== 'string' || !VersionPattern.test(version))
        throw new ThemeError('"version" has to look like "1.0.0".')

    const { base } = value
    if (typeof base !== 'string' || !Object.hasOwn(DiscordThemes, base))
        throw new ThemeError(
            `"base" has to be one of ${Object.keys(DiscordThemes).join(', ')}.`,
        )

    const theme: Theme = {
        format: ThemeFormat,
        id,
        name: readText(value, 'name', 40),
        version,
        base: base as ThemeBase,
    }

    if (value.description !== undefined)
        theme.description = readText(value, 'description', 200)
    if (value.author !== undefined) theme.author = readText(value, 'author', 40)

    const palette = readPalette(value.palette)
    const colors = readColors(value.colors, 'colors')
    const raw = readColors(value.raw, 'raw')

    if (palette) theme.palette = palette
    if (colors) theme.colors = colors
    if (raw) theme.raw = raw

    if (!palette && !colors && !raw)
        throw new ThemeError('The theme has no colors.')

    return theme
}

function readText(
    value: Record<string, unknown>,
    key: string,
    maxLength: number,
): string {
    const text = value[key]
    if (typeof text !== 'string' || !text.trim())
        throw new ThemeError(`"${key}" has to be a text.`)

    // One line, so a name can't push the rest of the page away
    const line = text.trim().replace(/\s+/g, ' ')
    if (line.length > maxLength)
        throw new ThemeError(
            `"${key}" can only have up to ${maxLength} characters.`,
        )

    return line
}

function readPalette(value: unknown): ThemePalette | undefined {
    if (value === undefined) return
    if (!isRecord(value)) throw new ThemeError('"palette" has to be an object.')

    const palette: ThemePalette = {}
    for (const key of PaletteKeys) {
        if (value[key] === undefined) continue

        const color = readColor(value[key], `palette.${key}`)
        if (color.length > 7)
            throw new ThemeError(`"palette.${key}" can't be see-through.`)

        palette[key] = color
    }

    return Object.keys(palette).length ? palette : undefined
}

function readColors(
    value: unknown,
    key: string,
): Record<string, HexColor> | undefined {
    if (value === undefined) return
    if (!isRecord(value)) throw new ThemeError(`"${key}" has to be an object.`)

    const colors: Record<string, HexColor> = {}
    for (const name of Object.keys(value)) {
        if (!ColorNamePattern.test(name))
            throw new ThemeError(
                `"${name.slice(0, 80)}" in "${key}" is not a color name.`,
            )

        colors[name] = readColor(value[name], `${key}.${name}`)
    }

    return Object.keys(colors).length ? colors : undefined
}

function readColor(value: unknown, where: string): HexColor {
    if (typeof value !== 'string' || !HexPattern.test(value))
        throw new ThemeError(`"${where}" has to be a color like "#1e2030".`)

    return normalizeHex(value)
}

/** Makes `#rrggbb`, or `#rrggbbaa` if the color is see-through. */
export function normalizeHex(hex: string): HexColor {
    let digits = hex.slice(1).toLowerCase()
    if (digits.length < 6) digits = digits.replace(/./g, '$&$&')
    if (digits.length === 8 && digits.endsWith('ff'))
        digits = digits.slice(0, 6)

    return `#${digits}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}
