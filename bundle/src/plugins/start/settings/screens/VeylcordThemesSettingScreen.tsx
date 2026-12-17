import { styles } from '@veylcord/components/_'
import Page from '@veylcord/components/Page'
import TableRowAssetIcon from '@veylcord/components/TableRowAssetIcon'
import { ToastActionCreators } from '@veylcord/discord/actions'
import { Design } from '@veylcord/discord/design'
import { Clipboard } from '@veylcord/externals/react-native-clipboard'
import { reloadApp } from '@veylcord/modules/native/app'
import { lookupGeneratedIconComponent } from '@veylcord/utils/discord'
import { useMemo } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useStore } from 'zustand/react'
import { BuiltInThemes } from '~/themes/builtin'
import { parseThemeText } from '~/themes/parse'
import {
    areThemesShown,
    chooseTheme,
    installTheme,
    previewTheme,
    removeTheme,
    themesStore,
} from '~/themes/store'
import type { Theme } from '~/themes/types'

const { Stack, TableRadioGroup, TableRadioRow, TableRow, TableRowGroup, Text } =
    Design

const CheckIcon = lookupGeneratedIconComponent('CheckmarkLargeIcon')
const CopyIcon = lookupGeneratedIconComponent('CopyIcon')
const ErrorIcon = lookupGeneratedIconComponent('CircleErrorIcon')

/** Stands for no theme, as a theme can't have an empty ID. */
const NoTheme = ''

export default function VeylcordThemesSettingScreen() {
    const { active, installed } = useStore(themesStore)

    const choose = (id: string) => {
        const theme = [...BuiltInThemes, ...installed].find(t => t.id === id)
        run(chooseTheme(theme ?? null))
    }

    return (
        <Page spacing={0}>
            <ScrollView style={styles.flex}>
                <Stack spacing={16} style={{ paddingBottom: 32 }}>
                    {!areThemesShown() && (
                        <Text variant="text-sm/medium" color="text-muted">
                            Discord keeps its own colors in Recovery Mode. The
                            theme you choose here shows up after a restart.
                        </Text>
                    )}
                    <TableRadioGroup
                        hasIcons
                        title="Theme"
                        value={active?.id ?? NoTheme}
                        onChange={choose}
                    >
                        <TableRadioRow
                            icon={<TableRowAssetIcon name="Discord" />}
                            label="Discord"
                            subLabel="The theme from Discord's appearance settings"
                            value={NoTheme}
                        />
                        {BuiltInThemes.map(renderThemeRow)}
                    </TableRadioGroup>
                    {installed.length > 0 && (
                        <TableRadioGroup
                            hasIcons
                            title="Added by you"
                            value={active?.id ?? NoTheme}
                            onChange={choose}
                        >
                            {installed.map(renderThemeRow)}
                        </TableRadioGroup>
                    )}
                    {active && (
                        <TableRowGroup hasIcons title={active.name}>
                            <TableRow
                                icon={<TableRowAssetIcon name="CopyIcon" />}
                                label="Copy theme"
                                subLabel="As text, to change it or to share it"
                                onPress={() => copyTheme(active)}
                            />
                            {installed.some(({ id }) => id === active.id) && (
                                <TableRow
                                    icon={
                                        <TableRowAssetIcon
                                            name="TrashIcon"
                                            variant="danger"
                                        />
                                    }
                                    label="Remove theme"
                                    variant="danger"
                                    onPress={() => run(removeTheme(active.id))}
                                />
                            )}
                        </TableRowGroup>
                    )}
                    <TableRowGroup hasIcons title="Actions">
                        <TableRow
                            icon={
                                <TableRowAssetIcon name="ClipboardListIcon" />
                            }
                            label="Add from clipboard"
                            subLabel="Copy the text of a theme first. Themes only have colors, so they can't run code."
                            onPress={() => run(addFromClipboard())}
                        />
                        <TableRow
                            icon={<TableRowAssetIcon name="RetryIcon" />}
                            label="Reload app"
                            subLabel="Some places only change their colors when Discord starts"
                            onPress={() => reloadApp()}
                        />
                    </TableRowGroup>
                </Stack>
            </ScrollView>
        </Page>
    )
}

const renderThemeRow = (theme: Theme) => (
    <TableRadioRow
        key={theme.id}
        icon={<ThemeSwatch theme={theme} />}
        label={theme.name}
        subLabel={theme.description ?? (theme.author && `By ${theme.author}`)}
        value={theme.id}
    />
)

const SwatchColors = [
    'BACKGROUND_BASE_LOWER',
    'BACKGROUND_SURFACE_HIGHEST',
    'CONTROL_PRIMARY_BACKGROUND_DEFAULT',
]

/** The background with a dot in the accent color. */
function ThemeSwatch({ theme }: { theme: Theme }) {
    const [background, border, accent] = useMemo(
        () => previewTheme(theme, SwatchColors),
        [theme],
    )

    return (
        <View
            style={[
                swatchStyles.background,
                { backgroundColor: background, borderColor: border },
            ]}
        >
            <View style={[swatchStyles.accent, { backgroundColor: accent }]} />
        </View>
    )
}

const swatchStyles = StyleSheet.create({
    background: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    accent: {
        width: 14,
        height: 14,
        borderRadius: 7,
    },
})

async function run(action: Promise<unknown>) {
    try {
        await action
    } catch (e) {
        ToastActionCreators.open('VEYLCORD_THEME_ERROR', {
            text: e instanceof Error ? e.message : String(e),
            icon: ErrorIcon,
        })
    }
}

async function addFromClipboard() {
    const theme = parseThemeText(await Clipboard.getString())

    await installTheme(theme)
    await chooseTheme(theme)

    ToastActionCreators.open('VEYLCORD_THEME_ADDED', {
        text: `Added ${theme.name}`,
        icon: CheckIcon,
    })
}

function copyTheme(theme: Theme) {
    Clipboard.setString(JSON.stringify(theme, null, 2))
    ToastActionCreators.open('VEYLCORD_THEME_COPIED', {
        text: 'Copied to clipboard',
        icon: CopyIcon,
    })
}
