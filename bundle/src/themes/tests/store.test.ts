import { createElement } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { defineModule, reset } from '../../../lib/modules/tests/harness'
import { nativeCalls } from '../../../lib/modules/tests/mocks/native'
import { BuiltInThemes } from '../builtin'
import discordColors from './discord-colors.json'
import type { FC, ReactElement } from 'react'
import type { Theme } from '../types'

const { files, recovery, writeDelays } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    writeDelays: [] as number[],
    recovery: { on: false },
}))

vi.mock('@veylcord/modules/native/fs', () => ({
    getConstants: () => ({ files: '/files' }),
    existsSync: (path: string) => files.has(path),
    readFileSync: (path: string) => files.get(path),
    writeFile: async (path: string, text: string) => {
        await new Promise(done => setTimeout(done, writeDelays.shift()))
        files.set(path, text)
    },
}))
vi.mock('@veylcord/plugins/_', () => ({
    get isDefaultsOnlyBoot() {
        return recovery.on
    },
}))
// There is no renderer here, so components are called directly
vi.mock('@veylcord/react', () => ({
    React: {
        createElement,
        useMemo: (create: () => unknown) => create(),
        useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
    },
}))
vi.mock('@veylcord/discord/flux', () => ({
    getStore: (name: string, callback: (store: unknown) => void) =>
        name === 'ThemeStore' && callback(themeStore),
}))
const Path = '/files/veylcord/themes.json'
const [, DeepSea, Nightfall] = BuiltInThemes as [Theme, Theme, Theme]
const Custom: Theme = {
    format: 1,
    id: 'custom',
    name: 'Custom',
    version: '1.0.0',
    base: 'light',
    colors: { TEXT_LINK: '#123456' },
}

class ThemeStore {
    emitChange = vi.fn()
    get theme() {
        return 'midnight'
    }
}

let themeStore: ThemeStore
let colors: typeof discordColors

const RootThemeContextProvider = () => null
const AppRootThemeContextProvider = () => null
/** What the rest of Discord gets. */
let design: { RootThemeContextProvider: FC<object> }

/** Starts the app like `src/preinit.ts` does, with modules like in Discord 352.6. */
async function start() {
    vi.resetModules()
    reset()
    themeStore = new (class extends ThemeStore {
        override get theme() {
            return 'midnight'
        }
    })()
    colors = structuredClone(discordColors)

    await import('../preinit')

    // Reads its color while it starts, like many modules of Discord do
    let early: string | undefined
    defineModule(587, module => {
        Object.assign(module.exports, {
            default: { unsafe_rawColors: colors.raw },
            RawColor: colors.raw,
            SemanticColor: colors.semantic,
        })
    })
    defineModule(11707, module => {
        early = __r(587).default.unsafe_rawColors.NEUTRAL_86
        Object.assign(module.exports, {
            RootThemeContextProvider,
            DisableCustomTheme: () => null,
        })
    })
    // Passes the theme on, but isn't the one with the context
    defineModule(17316, module => {
        Object.assign(module.exports, {
            RootThemeContextProvider: AppRootThemeContextProvider,
        })
    })
    // Copies it while it starts
    defineModule(13171, module => {
        design = Object.assign(module.exports, {
            RootThemeContextProvider: __r(11707).RootThemeContextProvider,
        })
    })
    expect(__r(17316).RootThemeContextProvider).toBe(
        AppRootThemeContextProvider,
    )
    __r(13171)

    await new Promise(resolve => setTimeout(resolve))

    return { early, ...(await import('../store')) }
}

/** What Discord's theme context gets. */
function renderRoot(props: object = {}): Record<string, any> {
    const element = design.RootThemeContextProvider(props) as ReactElement<
        Record<string, any>
    >
    expect(element.type).toBe(RootThemeContextProvider)
    return element.props
}

const saved = () => JSON.parse(files.get(Path) ?? 'null')
const sentColors = () =>
    nativeCalls
        .filter(([name]) => name === 'veylcord.themes.setColors')
        .map(([, [selection]]) => JSON.parse((selection as string) ?? 'null'))

const background = () =>
    (colors.raw as Record<string, string>)[
        colors.semantic.BACKGROUND_BASE_LOWER.darker.raw
    ]

beforeEach(() => {
    files.clear()
    recovery.on = false
})

describe('without a theme', () => {
    test('Discord looks like Discord', async () => {
        const { getShownTheme } = await start()

        expect(getShownTheme()).toBeNull()
        expect(colors).toEqual(discordColors)
        expect(themeStore.theme).toBe('midnight')
        expect(
            renderRoot({ theme: 'midnight', enabledExperiments: ['a'] }),
        ).toEqual({
            theme: 'midnight',
            enabledExperiments: ['a'],
        })
        expect(renderRoot().enabledExperiments).toBeUndefined()
        expect(files.size).toBe(0)
    })
})

describe('with a theme', () => {
    test('colors are ready before Discord reads them', async () => {
        files.set(Path, JSON.stringify({ format: 1, active: 'deep-sea' }))

        const { early, getShownTheme } = await start()
        expect(getShownTheme()).toEqual(DeepSea)
        expect(early).toBe('#0c1b26')
        expect(themeStore.theme).toBe('darker')
    })

    test('everything changes without a restart', async () => {
        const { chooseTheme } = await start()
        const before = renderRoot({ enabledExperiments: ['a'] })

        await chooseTheme(DeepSea)
        expect(background()).toBe('#0c1b26')
        expect(themeStore.theme).toBe('darker')
        expect(themeStore.emitChange).toHaveBeenCalledTimes(1)

        const first = renderRoot({ enabledExperiments: ['a'] })
        expect(first.enabledExperiments).toHaveLength(2)
        expect(first.enabledExperiments[0]).toBe('a')

        await chooseTheme(Nightfall)
        const second = renderRoot({ enabledExperiments: ['a'] })
        expect(background()).toBe('#15172b')
        expect(second.enabledExperiments).not.toEqual(first.enabledExperiments)

        await chooseTheme(null)
        expect(colors).toEqual(discordColors)
        expect(themeStore.theme).toBe('midnight')
        expect(renderRoot({ enabledExperiments: ['a'] })).toEqual(before)
        expect(themeStore.emitChange).toHaveBeenCalledTimes(3)
    })

    test('it is there after a restart', async () => {
        const { chooseTheme } = await start()
        await chooseTheme(DeepSea)
        expect(saved()).toEqual({
            format: 1,
            active: 'deep-sea',
            installed: [],
        })

        const { getShownTheme, chooseTheme: chooseAgain } = await start()
        expect(getShownTheme()).toEqual(DeepSea)

        await chooseAgain(null)
        expect((await start()).getShownTheme()).toBeNull()
    })

    test('the app gets the colors', async () => {
        const { chooseTheme } = await start()

        await chooseTheme(Custom)
        await chooseTheme(null)
        expect(sentColors()).toEqual([
            {
                plugin: 'veylcord',
                group: 'themes',
                theme: 'custom',
                values: {
                    raw: {},
                    semantic: { light: { TEXT_LINK: '#123456' } },
                },
            },
            null,
        ])
    })

    test('a theme that fails keeps the one before', async () => {
        const { chooseTheme, getShownTheme } = await start()
        await chooseTheme(DeepSea)

        const broken = { ...Custom, palette: { accent: null } } as never
        Object.defineProperty(broken, 'colors', {
            get() {
                throw new Error('broken')
            },
        })
        await expect(chooseTheme(broken)).rejects.toThrow('broken')

        expect(getShownTheme()).toEqual(DeepSea)
        expect(background()).toBe('#0c1b26')
        expect(saved().active).toBe('deep-sea')
    })

    test('fast changes save the last one', async () => {
        const { chooseTheme } = await start()
        writeDelays.push(20, 10, 0)
        await Promise.all([
            chooseTheme(DeepSea),
            chooseTheme(null),
            chooseTheme(Nightfall),
        ])
        expect(saved().active).toBe('nightfall')
    })
})

describe('themes of the user', () => {
    test('stay after a restart', async () => {
        const { installTheme, chooseTheme } = await start()
        await installTheme(Custom)
        await chooseTheme(Custom)

        const { themesStore } = await start()
        expect(themesStore.getState()).toMatchObject({
            active: Custom,
            installed: [Custom],
        })
        expect(themeStore.theme).toBe('light')
    })

    test('update when added again', async () => {
        const { installTheme, chooseTheme, themesStore } = await start()
        await installTheme(Custom)
        await chooseTheme(Custom)

        const updated = { ...Custom, colors: { TEXT_LINK: '#654321' } }
        await installTheme(updated)

        expect(themesStore.getState().installed).toEqual([updated])
        expect(
            (colors.raw as Record<string, string>)[
                colors.semantic.TEXT_LINK.light.raw
            ],
        ).toBe('#654321')
    })

    test('can not replace a built-in one', async () => {
        const { installTheme, themesStore } = await start()
        await expect(
            installTheme({ ...Custom, id: 'deep-sea' }),
        ).rejects.toThrow('already has a theme')
        expect(themesStore.getState().installed).toEqual([])
    })

    test('turn off when removed', async () => {
        const { installTheme, chooseTheme, removeTheme, themesStore } =
            await start()
        await installTheme(Custom)
        await chooseTheme(Custom)
        await removeTheme('custom')

        expect(themesStore.getState()).toMatchObject({
            active: null,
            installed: [],
        })
        expect(colors).toEqual(discordColors)
        expect(saved()).toEqual({ format: 1, active: null, installed: [] })
    })

    test('can be removed while another is on', async () => {
        const { installTheme, chooseTheme, removeTheme, getShownTheme } =
            await start()
        await installTheme(Custom)
        await chooseTheme(DeepSea)
        await removeTheme('custom')
        expect(getShownTheme()).toEqual(DeepSea)
    })
})

describe('a broken file', () => {
    test.each([
        ['no JSON', '{'],
        ['nothing', 'null'],
        ['a theme that is gone', '{ "format": 1, "active": "gone" }'],
        ['a wrong list', '{ "format": 1, "active": "gone", "installed": 5 }'],
    ])('starts without a theme (%s)', async (_, text) => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        files.set(Path, text)

        const { getShownTheme } = await start()
        expect(getShownTheme()).toBeNull()
        expect(colors).toEqual(discordColors)
    })

    test('keeps the themes that work', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        files.set(
            Path,
            JSON.stringify({
                format: 1,
                active: 'custom',
                installed: [{ id: 'broken' }, Custom],
            }),
        )

        const { themesStore } = await start()
        expect(themesStore.getState()).toMatchObject({
            active: Custom,
            installed: [Custom],
        })
    })
})

describe('recovery mode', () => {
    beforeEach(() => {
        recovery.on = true
        files.set(Path, JSON.stringify({ format: 1, active: 'deep-sea' }))
    })

    test('looks like Discord', async () => {
        const { getShownTheme, themesStore, previewTheme } = await start()

        expect(themesStore.getState().active).toEqual(DeepSea)
        expect(getShownTheme()).toBeNull()
        expect(colors).toEqual(discordColors)
        expect(themeStore.theme).toBe('midnight')
        expect(renderRoot().enabledExperiments).toBeUndefined()
        expect(previewTheme(DeepSea, ['BACKGROUND_BASE_LOWER'])).toEqual([
            '#0c1b26',
        ])
    })

    test('can choose a theme for the next start', async () => {
        const { chooseTheme } = await start()
        await chooseTheme(Nightfall)

        expect(colors).toEqual(discordColors)
        expect(themeStore.emitChange).not.toHaveBeenCalled()
        expect(saved().active).toBe('nightfall')
        expect(sentColors()).toMatchObject([
            { theme: 'nightfall', values: { raw: { NEUTRAL_86: '#15172b' } } },
        ])
    })

    test('can turn the theme off for the next start', async () => {
        const { chooseTheme } = await start()
        await chooseTheme(null)
        expect(saved().active).toBeNull()
        expect(sentColors()).toEqual([null])

        recovery.on = false
        expect((await start()).getShownTheme()).toBeNull()
    })
})
