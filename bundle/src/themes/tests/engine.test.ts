import { beforeEach, describe, expect, test } from 'vitest'
import { BuiltInThemes } from '../builtin'
import { createThemeEngine } from '../engine'
import { getContrast, toHex, toOklab } from '../oklab'
import { parseTheme } from '../parse'
import discordColors from './discord-colors.json'
import type { ThemeEngine } from '../engine'
import type { ColorTables } from '../palette'
import type { DiscordTheme, Theme } from '../types'

const theme = (changes: Partial<Theme>): Theme => ({
    format: 1,
    id: 'test',
    name: 'Test',
    version: '1.0.0',
    base: 'dark',
    ...changes,
})

let tables: ColorTables
let engine: ThemeEngine

beforeEach(() => {
    tables = structuredClone(discordColors)
    engine = createThemeEngine(tables)
})

/** Reads a color like Discord does. */
function read(name: string, base: DiscordTheme = 'darker') {
    const { raw, opacity } = tables.semantic[name]![base]
    return { color: tables.raw[raw], opacity }
}

describe('colors of Discord', () => {
    test('stay without a theme', () => {
        engine.apply(null)
        expect(tables).toEqual(discordColors)
    })

    test('come back when a theme is turned off', () => {
        for (const other of BuiltInThemes) {
            engine.apply(other)
            expect(tables).not.toEqual(discordColors)
        }
        engine.apply(
            theme({
                raw: { NEUTRAL_86: '#010203' },
                colors: { TEXT_LINK: '#fff000' },
            }),
        )

        engine.apply(null)
        expect(tables).toEqual(discordColors)
    })

    test('do not mix with the theme before', () => {
        engine.apply(BuiltInThemes[1]!)
        engine.apply(theme({ colors: { TEXT_LINK: '#fff000' } }))

        expect(read('TEXT_LINK').color).toBe('#fff000')
        expect(read('TEXT_DEFAULT').color).toBe(
            discordColors.raw[
                discordColors.semantic.TEXT_DEFAULT.darker.raw as 'NEUTRAL_5'
            ],
        )
    })
})

describe('colors of a theme', () => {
    test('only change the base it was made for', () => {
        engine.apply(theme({ base: 'ash', colors: { TEXT_LINK: '#123456' } }))

        expect(read('TEXT_LINK', 'dark')).toEqual({
            color: '#123456',
            opacity: 1,
        })
        for (const base of ['darker', 'light', 'midnight'] as const)
            expect(tables.semantic.TEXT_LINK![base]).toEqual(
                discordColors.semantic.TEXT_LINK[base],
            )
    })

    test('can be see-through', () => {
        engine.apply(theme({ colors: { MENTION_BACKGROUND: '#ff000033' } }))

        const { color, opacity } = read('MENTION_BACKGROUND')
        expect(color).toBe('#ff000033')
        expect(opacity).toBeCloseTo(0.2, 5)
    })

    test('can have names this version of Discord does not know', () => {
        engine.apply(
            theme({
                colors: { GONE_COLOR: '#123456', TEXT_LINK: '#123456' },
                raw: { GONE_1: '#123456' },
            }),
        )

        expect(tables.semantic.GONE_COLOR).toBeUndefined()
        expect(tables.raw.GONE_1).toBeUndefined()
        expect(read('TEXT_LINK').color).toBe('#123456')
    })

    test('win over the palette', () => {
        engine.apply(
            theme({
                palette: { background: '#0c1b26', accent: '#ffe066' },
                raw: { NEUTRAL_92: '#010101' },
                colors: { CONTROL_PRIMARY_TEXT_DEFAULT: '#332200' },
            }),
        )

        expect(read('BACKGROUND_BASE_LOWEST').color).toBe('#010101')
        expect(read('CONTROL_PRIMARY_TEXT_DEFAULT').color).toBe('#332200')
    })
})

describe('palette', () => {
    test.each([
        ['dark', 'darker'],
        ['ash', 'dark'],
        ['light', 'light'],
        ['onyx', 'midnight'],
    ] as const)(
        'uses its own colors as they are (%s)',
        (base, discordTheme) => {
            const palette =
                base === 'light'
                    ? {
                          background: '#f8f2e6',
                          text: '#3b3128',
                          accent: '#b4532a',
                      }
                    : {
                          background: '#0c1b26',
                          text: '#f3f0eb',
                          accent: '#1c93ad',
                      }
            engine.apply(theme({ base, palette }))

            const get = (name: string) => read(name, discordTheme).color
            expect(get('BACKGROUND_BASE_LOWER')).toBe(palette.background)
            expect(get('TEXT_DEFAULT')).toBe(palette.text)
            expect(get('CONTROL_PRIMARY_BACKGROUND_DEFAULT')).toBe(
                palette.accent,
            )
        },
    )

    test('keeps grays in the same order', () => {
        engine.apply(theme({ palette: { background: '#1e1613' } }))

        const lightness = Object.entries(tables.raw)
            .filter(([name]) => /^NEUTRAL_\d+$/.test(name))
            .sort(([a], [b]) => Number(a.slice(8)) - Number(b.slice(8)))
            .map(([, hex]) => toOklab(hex).l)

        expect(lightness.length).toBeGreaterThan(20)
        for (let i = 1; i < lightness.length; i++)
            expect(lightness[i]!).toBeLessThan(lightness[i - 1]!)
    })

    test('keeps black and white', () => {
        for (const base of ['light', 'dark', 'ash'] as const) {
            engine.apply(theme({ base, palette: { background: '#3b2a1e' } }))
            expect(tables.raw.NEUTRAL_100).toBe('#000000')
            expect(tables.raw.NEUTRAL_1).toBe('#ffffff')
        }
    })

    test('keeps how see-through a color is', () => {
        engine.apply(BuiltInThemes[1]!)

        expect(read('BACKGROUND_MOD_SUBTLE').color).toMatch(/^#.{6}1f$/)
        expect(read('MENTION_BACKGROUND').color).toMatch(/^#1c93ad3d$/)
    })

    test('leaves colors with a meaning', () => {
        engine.apply(BuiltInThemes[1]!)

        expect(tables.raw.RED_NEW_50).toBe(discordColors.raw.RED_NEW_50)
        expect(read('TEXT_LINK').color).toBe(
            discordColors.raw[
                discordColors.semantic.TEXT_LINK.darker.raw as 'NEUTRAL_1'
            ],
        )
    })

    test('puts dark text on a light accent', () => {
        const onAccent = () => [
            read('CONTROL_PRIMARY_TEXT_DEFAULT').color,
            read('CHECKBOX_ICON_ACTIVE').color,
        ]

        engine.apply(theme({ palette: { accent: '#ffe066' } }))
        expect(onAccent()).toEqual(['#16161a', '#16161a'])

        engine.apply(theme({ palette: { accent: '#1c93ad' } }))
        expect(onAccent()).toEqual(['#ffffff', '#ffffff'])
    })

    test.each([
        [
            'black',
            { background: '#000000', text: '#ffffff', accent: '#000000' },
        ],
        [
            'white',
            { background: '#ffffff', text: '#000000', accent: '#ffffff' },
        ],
        ['a strong color', { background: '#ff0000', accent: '#00ff00' }],
    ])('always makes real colors (%s)', (_, palette) => {
        for (const base of ['light', 'ash', 'dark', 'onyx'] as const) {
            engine.apply(theme({ base, palette }))
            for (const hex of Object.values(tables.raw))
                expect(hex).toMatch(/^#([0-9a-f]{6}|[0-9a-f]{8})$/)
        }
    })

    test('does nothing if Discord changed its colors', () => {
        const other = { raw: { A_1: '#123456' }, semantic: {} }
        createThemeEngine(other).apply(BuiltInThemes[1]!)
        expect(other.raw).toEqual({ A_1: '#123456' })
    })
})

describe('built-in themes', () => {
    test('are valid, and have their own ID', () => {
        for (const builtIn of BuiltInThemes)
            expect(parseTheme(builtIn)).toEqual(builtIn)

        const ids = BuiltInThemes.map(({ id }) => id)
        expect(new Set(ids).size).toBe(ids.length)
    })

    test.each(BuiltInThemes.map(t => [t.name, t] as const))(
        '%s is easy to read',
        (_, builtIn) => {
            const contrast = (text: string, background: string) => {
                const [a, b] = engine.preview(builtIn, [text, background])
                return getContrast(a!, b!)
            }

            for (const background of [
                'BACKGROUND_BASE_LOWEST',
                'BACKGROUND_BASE_LOWER',
                'BACKGROUND_BASE_LOW',
                'BACKGROUND_SURFACE_HIGH',
                'BACKGROUND_SURFACE_HIGHEST',
            ]) {
                expect(contrast('TEXT_DEFAULT', background)).toBeGreaterThan(7)
                expect(contrast('TEXT_SUBTLE', background)).toBeGreaterThan(4.5)
                expect(contrast('TEXT_MUTED', background)).toBeGreaterThan(4)
                expect(contrast('TEXT_LINK', background)).toBeGreaterThan(4)
                expect(contrast('TEXT_BRAND', background)).toBeGreaterThan(4)
            }

            expect(
                contrast(
                    'CONTROL_PRIMARY_TEXT_DEFAULT',
                    'CONTROL_PRIMARY_BACKGROUND_DEFAULT',
                ),
            ).toBeGreaterThan(3)
        },
    )
})

describe('native colors', () => {
    test('have every color that looks different', () => {
        const changed = theme({
            raw: { NEUTRAL_86: '#010203', NEUTRAL_92: '#121214' },
            colors: { TEXT_LINK: '#fff00080' },
        })

        expect(engine.getNativeColors(changed)).toEqual({
            raw: { NEUTRAL_86: '#010203' },
            semantic: {
                darker: {
                    BACKGROUND_BASE_LOWER: '#010203',
                    TEXT_LINK: '#fff00080',
                },
            },
        })
    })

    test('change for all themes of Discord with a palette', () => {
        const { semantic, raw } = engine.getNativeColors(BuiltInThemes[1]!)
        expect(Object.keys(semantic).sort()).toEqual([
            'dark',
            'darker',
            'light',
            'midnight',
        ])
        expect(raw.BLURPLE_50).toBe('#1c93ad')
        expect(semantic.darker!.MENTION_BACKGROUND).toBe('#1c93ad3d')
        expect(Object.keys(raw).filter(n => n.startsWith('VEYLCORD'))).toEqual(
            [],
        )
    })
})

test('native colors are the ones Discord reads', () => {
    for (const builtIn of BuiltInThemes) {
        engine.apply(builtIn)
        const { semantic } = engine.getNativeColors(builtIn)

        for (const [base, changed] of Object.entries(semantic))
            for (const [name, hex] of Object.entries(changed))
                expect(hex.slice(0, 7)).toBe(
                    read(name, base as DiscordTheme).color!.slice(0, 7),
                )
    }
})

describe('preview', () => {
    test('shows a theme without applying it', () => {
        const names = ['BACKGROUND_BASE_LOWER', 'TEXT_LINK', 'GONE_COLOR']
        const preview = engine.preview(
            theme({
                palette: { background: '#0c1b26' },
                colors: { TEXT_LINK: '#fff000' },
            }),
            names,
        )

        expect(preview).toEqual(['#0c1b26', '#fff000', undefined])
        expect(tables).toEqual(discordColors)
    })

    test('does not depend on the theme that is shown', () => {
        const names = ['BACKGROUND_BASE_LOWER', 'TEXT_BRAND']
        const before = engine.preview(BuiltInThemes[2]!, names)
        engine.apply(BuiltInThemes[4]!)
        expect(engine.preview(BuiltInThemes[2]!, names)).toEqual(before)
    })
})

test.each(['#000000', '#ffffff', '#5865f2', '#ff0000', '#00ff00', '#0000ff'])(
    '%s stays the same through OKLab',
    hex => {
        expect(toHex(toOklab(hex))).toBe(hex)
    },
)
