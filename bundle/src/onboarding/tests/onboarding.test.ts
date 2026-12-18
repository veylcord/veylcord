import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { NetworkReport } from '~/plugins/start/settings/network'

const mocks = vi.hoisted(() => ({
    files: new Map<string, string>(),
    failWrites: { on: false },
    recovery: { on: false },
    platform: { OS: 'android' },
    themesShown: { on: true },
    plugins: new Map<string, object>(),
    report: { value: null as unknown },
    reportFails: { on: false },
    parts: {} as Record<string, unknown>,
    actions: {
        value: undefined as
            | { pushLazy: ReturnType<typeof vi.fn>; popWithKey: () => void }
            | undefined,
    },
    flux: new Map<string, Set<(payload: any) => any>>(),
}))

vi.mock('@veylcord/modules/native/fs', () => ({
    getConstants: () => ({ files: '/files' }),
    existsSync: (path: string) => mocks.files.has(path),
    readFileSync: (path: string) => mocks.files.get(path),
    writeFile: async (path: string, text: string) => {
        if (mocks.failWrites.on) throw new Error('Disk full')
        mocks.files.set(path, text)
    },
}))
vi.mock('@veylcord/plugins/_', () => ({
    get isDefaultsOnlyBoot() {
        return mocks.recovery.on
    },
    pList: mocks.plugins,
}))
vi.mock('@veylcord/discord/flux', () => ({
    onFluxEventDispatched: (type: string, patch: (payload: any) => any) => {
        let set = mocks.flux.get(type)
        if (!set) mocks.flux.set(type, (set = new Set()))
        set.add(patch)
        return () => set.delete(patch)
    },
}))
vi.mock('@veylcord/discord/design', () => ({ Design: mocks.parts }))
vi.mock('@veylcord/discord/utils/modules/finders', () => ({
    lookupModuleWithImportedPath: (path: string) =>
        path === 'actions/ModalActionCreators.tsx' && mocks.actions.value
            ? [{ default: mocks.actions.value }]
            : [],
}))
vi.mock('react-native', () => ({ Platform: mocks.platform }))
vi.mock('~/plugins/start/settings/network', () => ({
    getNetworkReport: async () => {
        if (mocks.reportFails.on) throw new Error('No such method')
        return mocks.report.value
    },
}))
vi.mock('~/themes/store', () => ({
    areThemesShown: () => mocks.themesShown.on,
}))
vi.mock('../OnboardingModal', () => ({ default: 'OnboardingModal' }))

const Path = '/files/veylcord/onboarding.json'

const report = (status: NetworkReport['status']) =>
    ({ status, consent: 'unasked' }) as NetworkReport

/** Sends an event through the patches, like Discord's dispatcher does. */
function dispatch(type: string) {
    let payload: unknown = { type }
    for (const patch of [...(mocks.flux.get(type) ?? [])])
        payload = patch(payload)
    return payload
}

function savedState() {
    const text = mocks.files.get(Path)
    return text === undefined ? undefined : JSON.parse(text)
}

const pushed = () => mocks.actions.value!.pushLazy.mock.calls

async function loadGuide() {
    vi.resetModules()
    return import('../index')
}

beforeEach(() => {
    vi.useRealTimers()
    mocks.files.clear()
    mocks.failWrites.on = false
    mocks.recovery.on = false
    mocks.platform.OS = 'android'
    mocks.themesShown.on = true
    mocks.plugins.clear()
    mocks.plugins.set('veylcord.silent-typing', {})
    mocks.report.value = report('disabled')
    mocks.reportFails.on = false
    mocks.flux.clear()
    for (const key of Object.keys(mocks.parts)) delete mocks.parts[key]
    Object.assign(mocks.parts, {
        Modal: () => null,
        getHeaderTextButton: () => () => null,
    })
    mocks.actions.value = { pushLazy: vi.fn(), popWithKey: vi.fn() }
})

describe('steps', () => {
    test('has welcome and done around the steps that apply', async () => {
        const { getSteps } = await import('../steps')

        expect(
            getSteps({ hasThemes: true, hasPlugins: true, hasNetwork: true }),
        ).toEqual(['welcome', 'theme', 'plugins', 'network', 'done'])
        expect(
            getSteps({ hasThemes: false, hasPlugins: true, hasNetwork: false }),
        ).toEqual(['welcome', 'plugins', 'done'])
        expect(
            getSteps({
                hasThemes: false,
                hasPlugins: false,
                hasNetwork: false,
            }),
        ).toEqual(['welcome', 'done'])
    })

    test('offers only built-in plugins', async () => {
        const { RecommendedPlugins } = await import('../steps')

        expect(RecommendedPlugins).toEqual([
            'veylcord.silent-typing',
            'veylcord.no-reply-mention',
            'veylcord.clean-links',
        ])
    })
})

describe('storage', () => {
    test('saves the result and keeps the first time', async () => {
        const storage = await import('../storage')

        expect(storage.wasOnboardingShown()).toBe(false)
        expect(storage.readOnboardingState()).toBeNull()

        await storage.saveOnboardingResult('shown', 1000)
        await storage.saveOnboardingResult('skipped', 5000)

        expect(storage.wasOnboardingShown()).toBe(true)
        expect(storage.readOnboardingState()).toEqual({
            format: 1,
            result: 'skipped',
            shownAt: 1000,
        })
    })

    test('counts a broken file as shown', async () => {
        const storage = await import('../storage')

        for (const text of ['{', 'null', '{"format":2}', '{"format":1}']) {
            mocks.files.set(Path, text)

            expect(storage.wasOnboardingShown()).toBe(true)
            expect(storage.readOnboardingState()).toBeNull()
        }
    })
})

describe('first opening', () => {
    test('opens after the first connection and saves before', async () => {
        vi.useFakeTimers()
        const { ShowDelayMs } = await loadGuide()

        // Discord's event must go on
        expect(dispatch('CONNECTION_OPEN')).toEqual({ type: 'CONNECTION_OPEN' })
        expect(mocks.flux.get('CONNECTION_OPEN')?.size).toBe(0)

        await vi.advanceTimersByTimeAsync(ShowDelayMs - 1)
        expect(pushed()).toHaveLength(0)

        await vi.advanceTimersByTimeAsync(1)
        expect(savedState()).toMatchObject({ format: 1, result: 'shown' })
        expect(pushed()).toHaveLength(1)

        const [component, props, key] = pushed()[0]!
        await expect(component).resolves.toEqual({
            default: 'OnboardingModal',
        })
        expect(key).toBe('VeylcordOnboarding')
        expect(props).toEqual({
            network: report('disabled'),
            steps: ['welcome', 'theme', 'plugins', 'network', 'done'],
        })

        // Only once
        dispatch('CONNECTION_OPEN')
        await vi.runAllTimersAsync()
        expect(pushed()).toHaveLength(1)
    })

    test('does not wait for a connection after it opened once', async () => {
        mocks.files.set(Path, '{"format":1,"result":"skipped","shownAt":1}')
        await loadGuide()

        expect(mocks.flux.get('CONNECTION_OPEN')).toBeUndefined()
    })

    test('does not wait for a connection in Recovery Mode', async () => {
        mocks.recovery.on = true
        await loadGuide()

        expect(mocks.flux.get('CONNECTION_OPEN')).toBeUndefined()
    })

    test('lets the network engine ask for consent first', async () => {
        mocks.report.value = report('permission-required')
        const { openFirstTime } = await loadGuide()

        await expect(openFirstTime()).resolves.toBe(false)
        expect(pushed()).toHaveLength(0)
        // So it opens on a later start
        expect(savedState()).toBeUndefined()
    })

    test('does not open if Discord lacks a part', async () => {
        const { openFirstTime } = await loadGuide()

        mocks.parts.getHeaderTextButton = undefined
        await expect(openFirstTime()).resolves.toBe(false)

        mocks.parts.getHeaderTextButton = () => () => null
        mocks.parts.Modal = undefined
        await expect(openFirstTime()).resolves.toBe(false)

        mocks.parts.Modal = () => null
        const actions = mocks.actions.value
        mocks.actions.value = undefined
        await expect(openFirstTime()).resolves.toBe(false)

        expect(actions!.pushLazy).not.toHaveBeenCalled()
        expect(savedState()).toBeUndefined()
    })

    test('does not open if it cannot remember that it did', async () => {
        mocks.failWrites.on = true
        const { openFirstTime } = await loadGuide()

        await expect(openFirstTime()).rejects.toThrow('Disk full')
        expect(pushed()).toHaveLength(0)
    })

    test('does not open twice', async () => {
        const { openFirstTime } = await loadGuide()

        await expect(openFirstTime()).resolves.toBe(true)
        await expect(openFirstTime()).resolves.toBe(false)
        expect(pushed()).toHaveLength(1)
    })
})

describe('steps shown', () => {
    test('has no network step on iOS', async () => {
        mocks.platform.OS = 'ios'
        const { openOnboarding } = await import('../open')

        await expect(openOnboarding()).resolves.toBe(true)
        expect(pushed()[0]![1]).toEqual({
            network: null,
            steps: ['welcome', 'theme', 'plugins', 'done'],
        })
    })

    test('has no network step when the engine does not run', async () => {
        mocks.reportFails.on = true
        const { openOnboarding } = await import('../open')

        await openOnboarding()
        mocks.reportFails.on = false
        mocks.report.value = null
        await openOnboarding()

        for (const [, props] of pushed())
            expect(props).toEqual({
                network: null,
                steps: ['welcome', 'theme', 'plugins', 'done'],
            })
    })

    test('leaves out themes and plugins that are not there', async () => {
        mocks.themesShown.on = false
        mocks.plugins.clear()
        mocks.plugins.set('someone.else', {})
        const { openOnboarding } = await import('../open')

        await openOnboarding()
        expect(pushed()[0]![1].steps).toEqual(['welcome', 'network', 'done'])
    })

    test('opens again from the settings, also after it was shown', async () => {
        mocks.files.set(Path, '{"format":1,"result":"finished","shownAt":1}')
        const { openOnboarding } = await import('../open')

        await expect(openOnboarding()).resolves.toBe(true)
        expect(pushed()).toHaveLength(1)
    })

    test('closes with the same key', async () => {
        const { closeOnboarding } = await import('../modal')

        closeOnboarding()
        expect(mocks.actions.value!.popWithKey).toHaveBeenCalledWith(
            'VeylcordOnboarding',
        )
    })
})
