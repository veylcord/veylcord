/**
 * Themes change the colors of the whole app.
 *
 * Part of the app and not a plugin, as a theme has to be ready before Discord reads its first color.
 *
 * @see {@link file://../../../docs/themes.md}
 */

import { getModules } from '@veylcord/modules/finders'
import { withProps } from '@veylcord/modules/finders/filters'
import { isDefaultsOnlyBoot } from '@veylcord/plugins/_'
import { createThemeEngine } from './engine'
import { loadThemes, startThemes } from './store'
import type { SemanticColor } from './palette'

import './discord'

loadThemes()

// ../discord_common/js/packages/tokens/native.tsx
getModules(
    withProps<{
        RawColor: Record<string, string>
        SemanticColor: Record<string, SemanticColor>
    }>('RawColor', 'SemanticColor'),
    ({ RawColor, SemanticColor }) => {
        try {
            startThemes(
                createThemeEngine({ raw: RawColor, semantic: SemanticColor }),
                // Recovery mode has to look like Discord, whatever the theme is
                !isDefaultsOnlyBoot,
            )
        } catch (e) {
            console.error('Failed to start the themes', e)
        }
    },
    { max: 1 },
)
