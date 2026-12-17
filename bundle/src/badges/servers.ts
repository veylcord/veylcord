import { ToastActionCreators } from '@veylcord/discord/actions'
import {
    getModuleWithImportedPath,
    lookupModuleWithImportedPath,
} from '@veylcord/discord/utils/modules/finders'
import { getModules } from '@veylcord/modules/finders'
import { withProps } from '@veylcord/modules/finders/filters'
import { beforeJSX } from '@veylcord/react/jsx-runtime'
import { lazyModule } from '@veylcord/utils/modules/lazy'
import { cloneElement, createElement, isValidElement } from 'react'
import { Pressable } from 'react-native'
import { replaceElements } from './utils'
import type { FC, ReactNode } from 'react'
import type { PressableProps } from 'react-native'
import type { AnyElement } from './utils'

interface Guild {
    id: string
}

interface GuildTraits {
    verified: boolean
}

const SupportServerId = '1582725926221905962'
const BadgeLabel = 'veylcord support server'

const isSupportServer = (guild?: Guild | null) => guild?.id === SupportServerId

const showToast = () =>
    ToastActionCreators.open('veylcord-support-server', { text: BadgeLabel })

// modules/guild_badge/GuildTraits.tsx
// Only used for showing badges, so this doesn't unlock anything
lazyModule(
    withProps<{ getGuildTraits(guild: Guild): GuildTraits }>('getGuildTraits'),
).instead('getGuildTraits', ([guild], getGuildTraits) => {
    const traits = getGuildTraits(guild)
    return isSupportServer(guild) ? { ...traits, verified: true } : traits
})

// The older badge, like on invites, reads the features of the server by itself
const VerifiedGuild = { id: SupportServerId, features: ['VERIFIED'] }

getModuleWithImportedPath<{ default: FC<{ guild?: Guild }> }>(
    'modules/guild/native/GuildBadge.tsx',
    ({ default: GuildBadge }) => {
        beforeJSX(GuildBadge, args => {
            const [type, props, key] = args
            return isSupportServer(props.guild)
                ? [type, { ...props, guild: VerifiedGuild }, key]
                : args
        })
    },
)

let PressableOpacity: FC<PressableProps> | undefined

getModules(
    withProps<
        Record<'PressableOpacity' | 'PressableHighlight', FC<PressableProps>>
    >('PressableOpacity', 'PressableHighlight'),
    exports => {
        PressableOpacity = exports.PressableOpacity
    },
    { max: 1 },
)

function isBadge(node: ReactNode): node is AnyElement {
    const [exports] = lookupModuleWithImportedPath<{ default: FC }>(
        'modules/guild/native/GuildBadgeV2.tsx',
    )
    return isValidElement(node) && node.type === exports?.default
}

function addToast(element: AnyElement) {
    const { onPress, children } = element.props

    // Already opens a toast, but with the text for verified servers
    if (onPress && isBadge(children))
        return cloneElement(element, { onPress: showToast })

    if (!isBadge(element)) return

    return createElement(
        PressableOpacity ?? Pressable,
        {
            accessibilityRole: 'button',
            accessibilityLabel: BadgeLabel,
            hitSlop: 8,
            onPress: showToast,
        },
        element,
    )
}

interface HeaderProps {
    guild?: Guild
    profile?: Guild
}

for (const path of [
    'modules/guild_action_sheet/native/components/GuildActionSheetHeader.tsx',
    'modules/guild_profile/native/components/GuildProfileHeader.tsx',
])
    getModuleWithImportedPath<{ default: FC<HeaderProps> }>(
        path,
        ({ default: Header }) => {
            // Called directly below, which only works for function components
            if (typeof Header !== 'function') return

            const SupportServerHeader: FC<HeaderProps> = props =>
                replaceElements(Header(props) as ReactNode, addToast)

            beforeJSX(Header, args => {
                const [type, props, key] = args
                return type === Header &&
                    isSupportServer(props.guild ?? props.profile)
                    ? [SupportServerHeader, props, key]
                    : args
            })
        },
    )
