export const Setting = {
    // MAIN SETTINGS

    Veylcord: 'Veylcord',
    VeylcordThemes: 'VeylcordThemes',
    VeylcordNetwork: 'VeylcordNetwork',

    // SUBSETTINGS

    VeylcordDiscord: 'VeylcordDiscord',
    VeylcordSourceRepository: 'VeylcordSourceRepository',
    VeylcordLicense: 'VeylcordLicense',
    Reload: 'Reload',
    VeylcordSetupGuide: 'VeylcordSetupGuide',
    VeylcordDeveloperMode: 'VeylcordDeveloperMode',
    VeylcordEnterRecoveryMode: 'VeylcordEnterRecoveryMode',

    VeylcordVersion: 'VeylcordVersion',
    ReactVersion: 'ReactVersion',
    ReactNativeVersion: 'ReactNativeVersion',
    HermesVersion: 'HermesVersion',
    LoaderVersion: 'LoaderVersion',
} as const

export const RouteNames = {
    [Setting.Veylcord]: 'Veylcord',
    [Setting.VeylcordThemes]: 'Themes',
    [Setting.VeylcordNetwork]: 'Network',
} as const
