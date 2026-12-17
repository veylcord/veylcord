# Themes

A theme changes the colors of the whole app. Users find them in **Settings > Veylcord > Themes**.

This page explains how to make a theme, and how themes work inside Veylcord.

## Make a theme

A theme is JSON text. It only has colors and a few texts, so a theme from somebody else can't run code, load pictures, or read anything.

```json
{
  "format": 1,
  "id": "deep-forest",
  "name": "Deep Forest",
  "description": "Dark green with a warm accent",
  "author": "Ada",
  "version": "1.0.0",
  "base": "dark",
  "palette": {
    "background": "#101c16",
    "accent": "#c9803a"
  }
}
```

1. Copy the text above and change it. In the app, **Copy theme** gives you the text of any theme.
2. Copy your text, and open **Settings > Veylcord > Themes** in Discord.
3. Tap **Add from clipboard**. The theme turns on right away.
4. To change it, edit the text and add it again. The same `id` replaces the old version.

Tap **Copy theme** to share it, and paste it into a message. A code block around it is fine.

| Field | Needed | What it is |
| --- | --- | --- |
| `format` | Yes | Always `1`. |
| `id` | Yes | Lowercase letters, numbers, and single dashes, up to 40 characters. Can't be the ID of a built-in theme. |
| `name` | Yes | Up to 40 characters. |
| `base` | Yes | The theme of Discord it starts from: `light`, `ash`, `dark`, or `onyx`. |
| `description` | No | Up to 200 characters. |
| `author` | No | Up to 40 characters. |
| `version` | No | Such as `1.0.0`, which is also the default. |
| `palette` | No | A few main colors. Veylcord makes all others from them. |
| `colors` | No | Single colors by what they are for, such as `TEXT_LINK`. |
| `raw` | No | Single colors of Discord's scales, such as `NEUTRAL_86`. |

A theme needs at least one color in `palette`, `colors`, or `raw`. Colors look like `#1e2030`. In `colors` and `raw` they can also be see-through, such as `#1e203080`.

### Start with the palette

| Color | What it changes |
| --- | --- |
| `background` | The color behind most screens. All grays follow it: cards, menus, borders, and quiet text. |
| `text` | Normal text. If you leave it out, it gets a hint of the background. |
| `accent` | Replaces Discord's blurple: buttons, switches, mentions, and more. |

Texts stay about as easy to read as in Discord's own themes, as Veylcord keeps the steps in brightness between the grays. Two things are up to you:

- Choose a `background` about as bright as the one of the `base`. Use `light` for a bright one, and `dark` or `ash` for a dark one.
- If white is hard to see on the `accent`, Veylcord puts dark text on it.

Red, green, and yellow keep their color, as they mean something in Discord.

### Change single colors

`colors` wins over `raw`, and `raw` wins over `palette`.

```json
"colors": {
  "TEXT_LINK": "#ffb86b",
  "MENTION_BACKGROUND": "#ffb86b33"
}
```

The names are Discord's. These are some that are easy to see:

| Name | Where |
| --- | --- |
| `BACKGROUND_BASE_LOWEST`, `BACKGROUND_BASE_LOWER`, `BACKGROUND_BASE_LOW` | Behind everything, from back to front |
| `BACKGROUND_SURFACE_HIGH`, `CARD_BACKGROUND_DEFAULT` | Cards and groups of settings |
| `TEXT_STRONG`, `TEXT_DEFAULT`, `TEXT_SUBTLE`, `TEXT_MUTED` | Text, from strong to quiet |
| `TEXT_LINK`, `TEXT_BRAND` | Links, and text in the accent color |
| `MENTION_BACKGROUND`, `MENTION_FOREGROUND` | Mentions |
| `CHANNELS_DEFAULT` | Channel names |
| `MOBILE_CHATINPUT_BACKGROUND_DEFAULT` | The message field |
| `CONTROL_PRIMARY_BACKGROUND_DEFAULT`, `CONTROL_PRIMARY_TEXT_DEFAULT` | Main buttons |

Discord changes its names from time to time. A name it doesn't know does nothing, and the rest of the theme still works.

## What stays as it is

- **Some places only change after a restart.** Discord reads a few colors once, when it starts. Use **Reload app** on the Themes page.
- **Discord's own theme settings do nothing while a theme is on.** Choose **Discord** on the Themes page to use them again. Veylcord never changes them.
- **Discord's color themes (Nitro)** mix with a theme. Turn one of them off.
- **Profiles with their own colors** keep them.
- **Recovery Mode** always shows Discord's colors. You can still choose another theme there, for the next start.

## How it works

Discord has about 450 semantic colors, such as `TEXT_LINK`. Each one points to one of about 1,700 raw colors for every theme of Discord. Nearly all grays come from one scale (`NEUTRAL_1` to `NEUTRAL_100`), and everything in blurple from another.

```
Start of the app (before any module of Discord)
  bundle/src/themes/preinit.ts   reads the chosen theme, waits for Discord's color tables,
                                 and writes the colors of the theme into them
  bundle/src/themes/discord.ts   tells Discord which of its themes is the base,
                                 and makes it create its styles again after a change
5 seconds later
  bundle/src/themes/start.ts     sends the colors to the loader
```

**The colors go into Discord's own tables** (`engine.ts`). No function that Discord uses for colors is replaced, so its contrast and saturation settings still work. Turning a theme off puts the old values back.

**The palette moves whole scales** (`palette.ts`). It works in [OKLab](https://bottosson.github.io/posts/oklab/), where the same step in brightness looks the same for every color. Grays are placed between black, the background, the text, and white. Blurple tones keep their distance in brightness and strength to the accent.

**A change shows up without a restart** because Discord keeps its styles per theme context. Veylcord adds an experiment that nobody has (`veylcord-<number>`) to the context. Discord doesn't know that context yet, so it makes its styles again.

**The chat is not JavaScript.** It takes its colors from the resources of the Android app. The bundle sends the new colors to the loader (`veylcord.themes.setColors`), and `ThemeSupport.kt` answers when Android is asked for one of them. It hooks only methods of Android, and only once a theme is on. The loader keeps the colors in `files/veylcord/theme-colors.txt`, as it needs them before the bundle runs.

The chosen theme and the added ones are in `files/veylcord/themes.json`.

| File | Content |
| --- | --- |
| `bundle/src/themes/parse.ts` | Checks a theme. Everything from a user goes through it, also what was saved. |
| `bundle/src/themes/palette.ts` | Makes all colors from a palette. |
| `bundle/src/themes/engine.ts` | Writes colors into Discord's tables, and restores them. |
| `bundle/src/themes/store.ts` | The chosen theme, the added ones, and saving. |
| `bundle/src/themes/builtin.ts` | The built-in themes. |
| `bundle/src/plugins/start/settings/screens/VeylcordThemesSettingScreen.tsx` | The Themes page. |
| `android/src/main/kotlin/app/veylcord/xposed/tweaks/ThemeSupport.kt` | The colors of the chat on Android. |

### Tests

`deno run test src/themes` in `bundle` runs the themes against modules shaped like the ones in Discord 352.6, with a part of its real color tables (`tests/discord-colors.json`). They also check that every built-in theme is easy to read. `ThemeColorsTest` in `android` checks how the loader reads and keeps the colors.

To check on a phone:

1. Choose a theme. The page, the tab bar, and the server list have to change right away.
2. Open a chat. Background, names, texts, mentions, and code blocks have to fit the theme.
3. Restart Discord. It has to start in the theme, without showing the old colors first.
4. Choose a theme with another base, such as Paper. The status bar icons have to stay visible.
5. Choose **Discord**, and restart. Everything has to look like before.
