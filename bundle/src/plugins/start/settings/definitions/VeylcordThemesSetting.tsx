import TableRowAssetIcon from '@veylcord/components/TableRowAssetIcon'
import { RouteNames, Setting } from '../constants'
import defer * as VeylcordThemesSettingScreen from '../screens/VeylcordThemesSettingScreen'
import type { SettingsItem } from '@veylcord/discord/modules/settings'

const VeylcordThemesSetting: SettingsItem = {
    parent: null,
    type: 'route',
    IconComponent: () => <TableRowAssetIcon name="PaintPaletteIcon" />,
    useTitle: () => 'Themes',
    screen: {
        route: RouteNames[Setting.VeylcordThemes],
        getComponent: () => VeylcordThemesSettingScreen.default,
    },
}

export default VeylcordThemesSetting
