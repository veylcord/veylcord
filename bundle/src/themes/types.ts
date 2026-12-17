/** Discord's own names for its themes, which its color tables use. */
export type DiscordTheme = 'light' | 'dark' | 'darker' | 'midnight'

/** The names Discord shows to people. `dark` is not the internal `dark` (Ash). */
export type ThemeBase = 'light' | 'ash' | 'dark' | 'onyx'

/** `#rrggbb` or `#rrggbbaa`, in lower case. */
export type HexColor = string

export interface ThemePalette {
    /** Color behind most screens. All grays follow it. */
    background?: HexColor
    /** Color of normal text. Follows the background if not set. */
    text?: HexColor
    /** Replaces Discord's blurple. */
    accent?: HexColor
}

/** A theme is only data, so adding one from somebody else can't run code. */
export interface Theme {
    format: 1
    id: string
    name: string
    description?: string
    author?: string
    version: string
    /** The theme of Discord it starts from. */
    base: ThemeBase
    palette?: ThemePalette
    /** Semantic colors, such as `TEXT_LINK`. */
    colors?: Record<string, HexColor>
    /** Raw colors, such as `NEUTRAL_86`. */
    raw?: Record<string, HexColor>
}

export const DiscordThemes: Record<ThemeBase, DiscordTheme> = {
    light: 'light',
    ash: 'dark',
    dark: 'darker',
    onyx: 'midnight',
}
