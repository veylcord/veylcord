import { pList } from '@veylcord/plugins/_'
import { Platform } from 'react-native'
import { getNetworkReport } from '~/plugins/start/settings/network'
import { areThemesShown } from '~/themes/store'
import { canOpenOnboarding, getModalActions, OnboardingKey } from './modal'
import OnboardingModal from './OnboardingModal'
import { getSteps, RecommendedPlugins } from './steps'
import type { NetworkReport } from '~/plugins/start/settings/network'
import type { OnboardingProps } from './modal'

/** Returns the report of the network engine, or `null` where it does not run. */
export async function readNetworkReport() {
    if (Platform.OS !== 'android') return null

    try {
        return await getNetworkReport()
    } catch {
        return null
    }
}

/** Opens the guide. Returns `false` if Discord lacks a part of it. */
export async function openOnboarding(network?: NetworkReport | null) {
    if (!canOpenOnboarding()) return false

    const report = network === undefined ? await readNetworkReport() : network
    const props: OnboardingProps = {
        network: report,
        steps: getSteps({
            hasThemes: areThemesShown(),
            hasPlugins: RecommendedPlugins.some(id => pList.has(id)),
            hasNetwork: report !== null,
        }),
    }

    getModalActions()!.pushLazy(
        Promise.resolve({ default: OnboardingModal }),
        props,
        OnboardingKey,
    )
    return true
}
