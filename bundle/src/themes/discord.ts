import { getStore } from '@veylcord/discord/flux'
import { getModules } from '@veylcord/modules/finders'
import { withProps } from '@veylcord/modules/finders/filters'
import { React } from '@veylcord/react'
import { getShownBase, getShownTheme, themesStore } from './store'
import type { ComponentType, FC } from 'react'

/**
 * Makes Discord follow a change of the theme.
 *
 * Has to run before any module of Discord. Parts of Discord load before the init stage,
 * and those keep the `jsx` function without our hooks, so this can't use `beforeJSX`.
 */

interface RootThemeContextProviderProps {
    enabledExperiments?: string[]
}

// Decides about everything that isn't a color, such as the status bar
getStore<{ theme: string }>('ThemeStore', store => {
    const prototype = Object.getPrototypeOf(store)
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'theme')
    if (!descriptor?.get || !descriptor.configurable) {
        console.error('Themes can only use the colors, as ThemeStore changed')
        return
    }

    const getTheme = descriptor.get
    Object.defineProperty(prototype, 'theme', {
        ...descriptor,
        get() {
            return getShownBase() ?? getTheme.call(this)
        },
    })

    let { revision } = themesStore.getState()
    themesStore.subscribe(state => {
        if (state.revision === revision) return
        revision = state.revision
        store.emitChange()
    })
})

// design/components/ThemeContextProvider/native/RootThemeContextProvider.native.tsx
getModules(
    withProps<{
        RootThemeContextProvider: ComponentType<RootThemeContextProviderProps>
        DisableCustomTheme: unknown
    }>('RootThemeContextProvider', 'DisableCustomTheme'),
    exports => {
        exports.RootThemeContextProvider = createThemedProvider(
            exports.RootThemeContextProvider,
        )
    },
    { max: 1 },
)

/**
 * Discord keeps the styles it made for a theme context, and makes new ones for a context it doesn't know.
 * An experiment nobody has makes the context a new one, so a theme shows up without a restart.
 */
function createThemedProvider(
    RootThemeContextProvider: ComponentType<RootThemeContextProviderProps>,
) {
    const getRevision = () => themesStore.getState().revision

    const ThemedRootThemeContextProvider: FC<
        RootThemeContextProviderProps
    > = props => {
        const { enabledExperiments } = props
        const revision = React.useSyncExternalStore(
            themesStore.subscribe,
            getRevision,
        )
        const themed = getShownTheme() !== null

        const experiments = React.useMemo(
            () =>
                themed
                    ? [...(enabledExperiments ?? []), `veylcord-${revision}`]
                    : enabledExperiments,
            [enabledExperiments, themed, revision],
        )

        return React.createElement(RootThemeContextProvider, {
            ...props,
            enabledExperiments: experiments,
        })
    }

    return ThemedRootThemeContextProvider
}
