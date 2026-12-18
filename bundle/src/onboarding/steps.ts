export type StepId = 'welcome' | 'theme' | 'plugins' | 'network' | 'done'

export interface StepOptions {
    hasThemes: boolean
    hasPlugins: boolean
    hasNetwork: boolean
}

/** Built-in plugins the guide offers. They are off by default. */
export const RecommendedPlugins = [
    'veylcord.silent-typing',
    'veylcord.no-reply-mention',
    'veylcord.clean-links',
] as const

/** Returns the steps to show, in order. Welcome and done are always there. */
export function getSteps({ hasThemes, hasPlugins, hasNetwork }: StepOptions) {
    const steps: StepId[] = ['welcome']

    if (hasThemes) steps.push('theme')
    if (hasPlugins) steps.push('plugins')
    if (hasNetwork) steps.push('network')
    steps.push('done')

    return steps
}
