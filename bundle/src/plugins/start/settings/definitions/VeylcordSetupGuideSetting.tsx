import TableRowAssetIcon from '@veylcord/components/TableRowAssetIcon'
import { ToastActionCreators } from '@veylcord/discord/actions'
import { isDefaultsOnlyBoot } from '@veylcord/plugins/_'
import { openOnboarding } from '~/onboarding/open'
import { Setting } from '../constants'
import type { SettingsItem } from '@veylcord/discord/modules/settings'

const VeylcordSetupGuideSetting: SettingsItem = {
    parent: Setting.Veylcord,
    type: 'pressable',
    IconComponent: () => <TableRowAssetIcon name="CompassIcon" />,
    useTitle: () => 'Setup Guide',
    useDescription: () =>
        isDefaultsOnlyBoot
            ? 'Unavailable in Recovery Mode. Reload to exit.'
            : 'Choose a theme, plugins, and network help again.',
    useIsDisabled: () => isDefaultsOnlyBoot,
    onPress: () => {
        openOnboarding()
            .then(opened => {
                if (!opened)
                    showFailureToast(
                        'This version of Discord lacks a part of it.',
                    )
            })
            .catch(e =>
                showFailureToast(e instanceof Error ? e.message : String(e)),
            )
    },
}

function showFailureToast(reason: string) {
    ToastActionCreators.open('VEYLCORD_SETUP_GUIDE_FAILED', {
        text: `Couldn't open the setup guide. ${reason}`,
        variant: 'critical',
    })
}

export default VeylcordSetupGuideSetting
