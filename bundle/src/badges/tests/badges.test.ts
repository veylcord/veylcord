import { createContext, createElement, Fragment, isValidElement } from 'react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { define, defineModule } from '../../../lib/modules/tests/harness'
import type { FC, ReactElement, ReactNode } from 'react'

const { open, hooks } = vi.hoisted(() => ({
    open: vi.fn(),
    hooks: new Map<unknown, (args: any) => any>(),
}))

vi.mock('@veylcord/discord/actions', () => ({ ToastActionCreators: { open } }))
vi.mock('@veylcord/react/jsx-runtime', () => ({
    beforeJSX: (type: unknown, hook: (args: any) => any) =>
        hooks.set(type, hook),
}))
vi.mock('react-native', () => ({ Pressable: 'Pressable' }))
vi.mock('~assets/VeylcordBadge', () => ({ default: 1 }))
vi.mock('~assets/VeylcordBadgeLight', () => ({ default: 2 }))
// There is no renderer here, so components are called directly
vi.mock('react', async original => ({
    ...(await original<typeof import('react')>()),
    useMemo: (create: () => unknown) => create(),
    useContext: (context: any) => context._currentValue,
}))

type Props = Record<string, any>

const Server = { id: '1582725926221905962' }
const OtherServer = { id: '1' }
const Developers = ['1567631979036549204', '1237835085206650953']

/** Creates an element like Discord does, through the hooks. */
function jsx(type: unknown, props: Props): ReactElement<Props> {
    const args = hooks.get(type)?.([type, props, undefined]) ?? [type, props]
    return createElement(args[0], args[1])
}

/** Renders components, down to the ones listed. */
function render(node: ReactNode, stopAt: unknown[]): ReactNode {
    if (Array.isArray(node)) return node.map(child => render(child, stopAt))
    if (!isValidElement<Props>(node)) return node
    if (typeof node.type === 'function' && !stopAt.includes(node.type))
        return render((node.type as FC<Props>)(node.props) as ReactNode, stopAt)
    return createElement(
        node.type,
        { ...node.props, key: node.key },
        render(node.props.children, stopAt),
    )
}

function findAll(node: ReactNode, type: unknown): ReactElement<Props>[] {
    if (Array.isArray(node)) return node.flatMap(n => findAll(n, type))
    if (!isValidElement<Props>(node)) return []
    return [
        ...(node.type === type ? [node] : []),
        ...findAll(node.props.children, type),
    ]
}

const tracker = define(1, { fileFinishedImporting: (_: string) => {} })
await import('@veylcord/discord/utils/modules/finders')
await new Promise(resolve => setTimeout(resolve))

/** Modules shaped like the ones in Discord 352.6. */
function defineWithPath(id: number, path: string, exports: object) {
    defineModule(id, module => {
        Object.assign(module.exports, exports)
        tracker.fileFinishedImporting(path)
    })
    return () => __r(id)
}

const ThemeContext: any = createContext({ theme: 'dark' })
const ProfileBadge: FC<Props> = () => null
let limitedLayout = false

const ProfileBadgeRows: FC<Props> = ({ userId, badges, catalogBadges }) => {
    const all = badges.map((badge: Props) =>
        createElement(ProfileBadge, {
            key: badge.id,
            id: badge.id,
            userId,
            source: { uri: `https://cdn/${badge.icon}` },
            label: badge.description,
            showToastOnPress: !limitedLayout,
        }),
    )
    if (!limitedLayout)
        return createElement('View', null, createElement('View', null, all))

    // Takes the images from a map, which unknown badges aren't in
    const catalog = catalogBadges?.slice(0, 3).map((badge: Props) =>
        createElement(ProfileBadge, {
            key: badge.badge_id,
            id: String(badge.badge_id),
            userId,
            source: undefined,
            catalogBadge: badge,
            label: badge.name,
            showToastOnPress: false,
        }),
    )
    const shown = catalog ?? all.slice(0, 3)
    const hidden = (catalogBadges ?? all).length - shown.length
    if (!shown.length) return null
    return createElement(
        'Pressable',
        null,
        createElement('View', null, shown, hidden > 0 && `+${hidden}`),
    )
}

const GuildBadge: FC<Props> = () => null
const GuildBadgeV2: FC<Props> = () => null
const PressableHighlight: FC<Props> = () => null
const PressableOpacity: FC<Props> = () => null
const verifiedToast = vi.fn()

const GuildActionSheetHeader: FC<Props> = ({ guild }) =>
    createElement(
        'View',
        null,
        createElement('GuildIcon', { guild }),
        createElement(
            'View',
            null,
            createElement(GuildBadgeV2, { guild }),
            createElement('Text', null, 'Name'),
        ),
    )

const GuildProfileHeader: FC<Props> = ({ profile }) =>
    createElement(
        'View',
        null,
        createElement('Text', null, 'Name'),
        createElement(
            PressableHighlight,
            { onPress: verifiedToast },
            createElement(GuildBadgeV2, { guild: { id: profile.id } }),
        ),
    )

const originalTraits = { verified: false, community: true, premium: true }

// Some modules exist before Veylcord's start, others only later
const { getGuildTraits } = { getGuildTraits: () => originalTraits }
const traits = define(10, { getGuildTraits })
define(11, { ThemeContext, useThemeContext: () => {} })
defineWithPath(12, 'modules/guild/native/GuildBadge.tsx', {
    default: GuildBadge,
})()

await import('..')

define(13, { ProfileBadgeRows })
define(14, { PressableOpacity, PressableHighlight })
defineWithPath(15, 'modules/guild/native/GuildBadgeV2.tsx', {
    default: GuildBadgeV2,
})()
defineWithPath(
    16,
    'modules/guild_action_sheet/native/components/GuildActionSheetHeader.tsx',
    { default: GuildActionSheetHeader },
)()
defineWithPath(
    17,
    'modules/guild_profile/native/components/GuildProfileHeader.tsx',
    { default: GuildProfileHeader },
)()
await new Promise(resolve => setTimeout(resolve))

beforeEach(() => {
    limitedLayout = false
    ThemeContext._currentValue = { theme: 'dark' }
    open.mockClear()
    verifiedToast.mockClear()
})

describe('developer badge', () => {
    const nitro = { id: 'premium', description: 'Nitro', icon: 'n' }
    const badgesOf = (props: Props) => {
        const tree = render(jsx(ProfileBadgeRows, props), [ProfileBadge])
        return findAll(tree, ProfileBadge).map(badge => badge.props)
    }

    test.each(Developers)('is the first badge of %s', userId => {
        const badges = [nitro]
        const [dev, other, ...rest] = badgesOf({ userId, badges })

        expect(dev).toMatchObject({
            source: 1,
            label: 'veylcord dev',
            showToastOnPress: true,
            userId,
        })
        expect(other).toMatchObject({ id: 'premium', label: 'Nitro' })
        expect(rest).toEqual([])
        expect(badges).toEqual([nitro])
    })

    test('shows without any other badge', () => {
        for (limitedLayout of [false, true])
            expect(
                badgesOf({ userId: Developers[0], badges: [] }),
            ).toMatchObject([{ source: 1, label: 'veylcord dev' }])
    })

    test('shows in the layout with a limit', () => {
        limitedLayout = true
        const badges = ['a', 'b', 'c', 'd'].map(id => ({ ...nitro, id }))
        const catalogBadges = [{ badge_id: 'a', name: 'A' }]
        const userId = Developers[1]

        const limited = badgesOf({ userId, badges })
        expect(limited.map(badge => badge.id)).toEqual([
            'veylcord_dev',
            'a',
            'b',
        ])

        const [dev, other] = badgesOf({ userId, badges, catalogBadges })
        expect(dev).toMatchObject({
            source: 1,
            label: 'veylcord dev',
            showToastOnPress: true,
        })
        expect(dev!.catalogBadge).toBeUndefined()
        expect(other).toMatchObject({ id: 'a', label: 'A' })
        expect(badgesOf({ userId, badges, catalogBadges: null })).toHaveLength(
            3,
        )
    })

    test('is darker on light themes', () => {
        ThemeContext._currentValue = { theme: 'light' }
        const [dev] = badgesOf({ userId: Developers[0], badges: [] })
        expect(dev!.source).toBe(2)
    })

    test('is not on other profiles', () => {
        const props = { userId: '123', badges: [nitro] }
        expect(jsx(ProfileBadgeRows, props).type).toBe(ProfileBadgeRows)
        expect(badgesOf(props).map(badge => badge.id)).toEqual(['premium'])
    })
})

describe('support server badge', () => {
    test('is verified, without changing other servers', () => {
        expect(traits.getGuildTraits(Server)).toEqual({
            ...originalTraits,
            verified: true,
        })
        expect(traits.getGuildTraits(OtherServer)).toBe(originalTraits)
        expect(traits.getGuildTraits(null)).toBe(originalTraits)
        expect(originalTraits.verified).toBe(false)
    })

    test('is verified in the older badge', () => {
        const props = { guild: Server, size: 'small' }
        expect(jsx(GuildBadge, props).props).toEqual({
            guild: { ...Server, features: ['VERIFIED'] },
            size: 'small',
        })
        expect(jsx(GuildBadge, { guild: OtherServer }).props.guild).toBe(
            OtherServer,
        )
        expect(jsx(GuildBadge, { guild: null }).props.guild).toBeNull()
    })

    test.each([
        ['server menu', GuildActionSheetHeader, 'guild', PressableOpacity],
        ['server profile', GuildProfileHeader, 'profile', PressableHighlight],
    ])('opens our toast in the %s', (_, Header, prop, Button) => {
        const stopAt = [GuildBadgeV2, PressableHighlight, PressableOpacity]
        const tree = render(jsx(Header, { [prop]: Server }), stopAt)

        const [button, ...others] = findAll(tree, Button)
        expect(others).toEqual([])
        expect(findAll(button, GuildBadgeV2)).toHaveLength(1)
        expect(findAll(tree, GuildBadgeV2)).toHaveLength(1)

        button!.props.onPress()
        expect(verifiedToast).not.toHaveBeenCalled()
        expect(open).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
            text: 'veylcord support server',
        })

        expect(jsx(Header, { [prop]: OtherServer }).type).toBe(Header)
    })
})

test('an error leaves what Discord rendered', async () => {
    const { replaceElements } = await import('../utils')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tree = createElement(Fragment, null, createElement('View'))

    expect(
        replaceElements(tree, () => {
            throw new Error('test')
        }),
    ).toBe(tree)
    expect(replaceElements(tree, () => undefined)).toBe(tree)
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
})
