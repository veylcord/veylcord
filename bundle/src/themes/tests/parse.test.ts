import { describe, expect, test } from 'vitest'
import {
    MaxThemeLength,
    normalizeHex,
    parseTheme,
    parseThemeText,
} from '../parse'

const Minimal = {
    format: 1,
    id: 'my-theme',
    name: 'My Theme',
    base: 'dark',
    palette: { accent: '#1c93ad' },
}

describe('parseTheme', () => {
    test('fills in the version', () => {
        expect(parseTheme(Minimal)).toEqual({ ...Minimal, version: '1.0.0' })
    })

    test('keeps everything a theme can have', () => {
        const theme = {
            ...Minimal,
            description: 'A theme',
            author: 'Ada',
            version: '2.1',
            palette: {
                background: '#0c1b26',
                text: '#ffffff',
                accent: '#1c93ad',
            },
            colors: { TEXT_LINK: '#76aff6' },
            raw: { NEUTRAL_86: '#0c1b2680' },
        }
        expect(parseTheme(theme)).toEqual(theme)
    })

    test('drops what it does not know', () => {
        expect(
            parseTheme({
                ...Minimal,
                script: 'alert(1)',
                palette: { accent: '#1c93ad', image: 'https://example.com' },
            }),
        ).toEqual({ ...Minimal, version: '1.0.0' })
    })

    test('makes texts one line', () => {
        const { name } = parseTheme({ ...Minimal, name: '  My \n\n\t Theme ' })
        expect(name).toBe('My Theme')
    })

    test.each([
        ['nothing', null, /has to be an object/],
        ['a list', [Minimal], /has to be an object/],
        ['no format', { ...Minimal, format: undefined }, /"format"/],
        ['a newer format', { ...Minimal, format: 2 }, /newer version/],
        ['no ID', { ...Minimal, id: undefined }, /"id"/],
        ['a path as ID', { ...Minimal, id: '../theme' }, /"id"/],
        ['an ID with spaces', { ...Minimal, id: 'my theme' }, /"id"/],
        ['an empty name', { ...Minimal, name: ' ' }, /"name"/],
        ['a long name', { ...Minimal, name: 'a'.repeat(41) }, /40 characters/],
        ['a broken version', { ...Minimal, version: 'v1' }, /"version"/],
        ['an unknown base', { ...Minimal, base: 'darker' }, /"base"/],
        ['a base of objects', { ...Minimal, base: 'toString' }, /"base"/],
        ['no colors', { ...Minimal, palette: {} }, /no colors/],
        ['a color name', { ...Minimal, palette: { accent: 'red' } }, /accent/],
        [
            'a see-through palette',
            { ...Minimal, palette: { background: '#00000080' } },
            /see-through/,
        ],
        ['a list of colors', { ...Minimal, colors: ['#fff'] }, /"colors"/],
        [
            'a broken color',
            { ...Minimal, colors: { TEXT_LINK: '#12345' } },
            /colors\.TEXT_LINK/,
        ],
        [
            'a name that is not a color',
            { ...Minimal, raw: { 'neutral-1': '#fff' } },
            /"neutral-1"/,
        ],
    ])('rejects %s', (_, value, message) => {
        expect(() => parseTheme(value)).toThrow(message)
    })

    test('does not touch the prototype', () => {
        const colors = JSON.parse('{ "__proto__": "#ffffff" }')
        expect(() => parseTheme({ ...Minimal, colors })).toThrow('__proto__')
    })
})

describe('parseThemeText', () => {
    const json = JSON.stringify(Minimal)

    test.each([
        ['JSON', json],
        ['spaces around', `\n  ${json}  \n`],
        ['a code block', `\`\`\`json\n${json}\n\`\`\``],
        ['a code block without a language', `\`\`\`\n${json}\n\`\`\``],
    ])('reads %s', (_, text) => {
        expect(parseThemeText(text).id).toBe('my-theme')
    })

    test.each([
        ['', /no theme/],
        ['hello', /not a theme/],
        [json.slice(0, -1), /not a theme/],
        [' '.repeat(10) + 'a'.repeat(MaxThemeLength + 1), /too long/],
    ])('explains what is wrong', (text, message) => {
        expect(() => parseThemeText(text)).toThrow(message)
    })
})

test.each([
    ['#ABC', '#aabbcc'],
    ['#abcd', '#aabbccdd'],
    ['#abcf', '#aabbcc'],
    ['#A1B2C3', '#a1b2c3'],
    ['#a1b2c3ff', '#a1b2c3'],
    ['#a1b2c300', '#a1b2c300'],
])('normalizes %s', (hex, expected) => {
    expect(normalizeHex(hex)).toBe(expected)
})
