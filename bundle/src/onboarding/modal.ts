import { Design } from '@veylcord/discord/design'
import { lookupModuleWithImportedPath } from '@veylcord/discord/utils/modules/finders'
import type { ComponentType } from 'react'
import type { NetworkReport } from '~/plugins/start/settings/network'
import type { StepId } from './steps'

/** Parts of Discord's design that Veylcord has no types for. Checked in Discord 352.6. */
export interface ModalParts {
    Modal?: ComponentType<{
        initialRouteName: string
        screens: Record<string, object>
    }>
    getHeaderTextButton?(text: string, onPress: () => void): ComponentType
}

interface ModalActions {
    pushLazy(
        component: Promise<{ default: ComponentType<any> }>,
        props: object,
        key: string,
    ): unknown
    popWithKey(key: string): void
}

export interface OnboardingProps {
    steps: StepId[]
    network: NetworkReport | null
}

export const OnboardingKey = 'VeylcordOnboarding'

export const getModalParts = () => Design as unknown as ModalParts

export const getModalActions = () =>
    lookupModuleWithImportedPath<{ default: ModalActions }>(
        'actions/ModalActionCreators.tsx',
    )[0]?.default

/** Returns whether Discord still has everything the guide uses. */
export function canOpenOnboarding() {
    const parts = getModalParts()
    return Boolean(
        getModalActions() && parts.Modal && parts.getHeaderTextButton,
    )
}

export function closeOnboarding() {
    getModalActions()?.popWithKey(OnboardingKey)
}
