/**
 * The setup guide. Opens once, after the first connection with Veylcord.
 *
 * Part of the app and not a plugin. Settings > Veylcord opens it again.
 */

import { onFluxEventDispatched } from '@veylcord/discord/flux'
import { isDefaultsOnlyBoot } from '@veylcord/plugins/_'
import { canOpenOnboarding } from './modal'
import { openOnboarding, readNetworkReport } from './open'
import { saveOnboardingResult, wasOnboardingShown } from './storage'

/** Gives Discord time to show its first screen. */
export const ShowDelayMs = 2500

/** Opens the guide if it never opened. Returns whether it opened. */
export async function openFirstTime() {
    if (isDefaultsOnlyBoot || wasOnboardingShown() || !canOpenOnboarding())
        return false

    const network = await readNetworkReport()
    // The native dialog asks for consent first
    if (network?.status === 'permission-required') return false

    // Saved first, so a crash or the back button does not open it again
    await saveOnboardingResult('shown')
    return openOnboarding(network)
}

if (!isDefaultsOnlyBoot && !wasOnboardingShown()) {
    const unsubscribe = onFluxEventDispatched('CONNECTION_OPEN', payload => {
        unsubscribe()
        setTimeout(() => {
            openFirstTime().catch(e =>
                console.error('Failed to open the setup guide', e),
            )
        }, ShowDelayMs)

        return payload
    })
}
