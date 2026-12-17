import { callNativeMethod } from '@veylcord/modules/native'
import {
    existsSync,
    getConstants,
    readFileSync,
    writeFile,
} from '@veylcord/modules/native/fs'
import { createStore } from 'zustand/vanilla'
import { BuiltInThemes } from './builtin'
import { parseTheme, ThemeError } from './parse'
import { DiscordThemes } from './types'
import type { ThemeEngine } from './engine'
import type { DiscordTheme, Theme } from './types'

export interface ThemesState {
    /** The theme the user chose, or `null` for Discord's own. */
    active: Theme | null
    /** Themes the user added. */
    installed: Theme[]
    /** Grows whenever the colors change. 0 until a theme was shown. */
    revision: number
}

interface SavedThemes {
    format: 1
    active: string | null
    installed: Theme[]
}

export const themesStore = createStore<ThemesState>(() => ({
    active: null,
    installed: [],
    revision: 0,
}))

let engine: ThemeEngine | undefined
/** Off in recovery mode, where Discord keeps its own colors. */
let showing = false

/** Has to be synchronous, as Discord reads its colors right after this. */
export function loadThemes() {
    try {
        const path = getPath()
        if (!existsSync(path)) return

        const saved: Partial<SavedThemes> = JSON.parse(readFileSync(path))

        const installed: Theme[] = []
        for (const theme of saved.installed ?? [])
            try {
                installed.push(parseTheme(theme))
            } catch (e) {
                console.error('Ignored a broken theme', e)
            }

        themesStore.setState({
            installed,
            active: findTheme(saved.active, installed) ?? null,
        })
    } catch (e) {
        console.error('Failed to load the themes', e)
    }
}

/** @param show Whether to show the chosen theme from now on. */
export function startThemes(newEngine: ThemeEngine, show: boolean) {
    engine = newEngine
    showing = show
    if (themesStore.getState().active) showActive()
}

export const areThemesShown = () => showing

/** The theme that is shown, which is none in recovery mode. */
export const getShownTheme = () =>
    showing ? themesStore.getState().active : null

/** The theme of Discord that the shown theme starts from. */
export function getShownBase(): DiscordTheme | undefined {
    const theme = getShownTheme()
    return theme ? DiscordThemes[theme.base] : undefined
}

/** Colors a theme would have, or none if Discord changed too much. */
export const previewTheme = (theme: Theme, names: readonly string[]) =>
    engine?.preview(theme, names) ?? []

/** Switches to a theme, or to Discord's own with `null`. */
export async function chooseTheme(theme: Theme | null) {
    const { active } = themesStore.getState()

    themesStore.setState({ active: theme })
    try {
        showActive()
    } catch (e) {
        themesStore.setState({ active })
        throw e
    }

    await Promise.all([save(), sendNativeColors()])
}

/** Adds a theme, or updates it if there is one with the same ID. */
export async function installTheme(theme: Theme) {
    if (BuiltInThemes.some(({ id }) => id === theme.id))
        throw new ThemeError(
            `Veylcord already has a theme with the ID "${theme.id}".`,
        )

    const { installed, active } = themesStore.getState()
    const exists = installed.some(({ id }) => id === theme.id)

    themesStore.setState({
        installed: exists
            ? installed.map(other => (other.id === theme.id ? theme : other))
            : [...installed, theme],
    })

    if (active?.id === theme.id) await chooseTheme(theme)
    else await save()
}

export async function removeTheme(id: string) {
    const { installed, active } = themesStore.getState()

    themesStore.setState({
        installed: installed.filter(theme => theme.id !== id),
    })

    if (active?.id === id) await chooseTheme(null)
    else await save()
}

/**
 * Gives the colors to the parts of the app that aren't JavaScript, such as the chat.
 *
 * They keep them for the next start. The values can change with an update of Discord,
 * so this also has to run once per start.
 */
export async function sendNativeColors() {
    if (!engine) return

    const theme = themesStore.getState().active
    await callNativeMethod('veylcord.themes.setColors', [
        theme
            ? JSON.stringify({
                  plugin: 'veylcord',
                  group: 'themes',
                  theme: theme.id,
                  values: engine.getNativeColors(theme),
              })
            : null,
    ])
}

function showActive() {
    if (!engine || !showing) return

    engine.apply(themesStore.getState().active)
    themesStore.setState(({ revision }) => ({ revision: revision + 1 }))
}

function findTheme(id: string | null | undefined, installed: Theme[]) {
    return [...BuiltInThemes, ...installed].find(theme => theme.id === id)
}

const getPath = () => `${getConstants().files}/veylcord/themes.json`

let saving: Promise<unknown> = Promise.resolve()

/** One after the other, so the last change is what stays. */
function save() {
    const write = async () => {
        const { active, installed } = themesStore.getState()
        const saved: SavedThemes = {
            format: 1,
            active: active?.id ?? null,
            installed,
        }
        await writeFile(getPath(), JSON.stringify(saved))
    }

    const result = saving.then(write)
    saving = result.catch(() => {})
    return result
}

declare module '@veylcord/modules/native' {
    interface NativeMethods {
        'veylcord.themes.setColors': [[selection: string | null], null]
    }
}
