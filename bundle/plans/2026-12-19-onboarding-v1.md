# Setup guide v1

The setup guide shows once, after the first login with Veylcord. It helps the user choose a theme, turn on built-in plugins, and decide about the network engine. A Skip button on every step closes it at once.

## Rules

- Part of the app, not a plugin. It lives in `src/onboarding/`.
- Shows once per install, also for users who update. Writes `files/veylcord/onboarding.json` when it opens, so a crash or the back button does not show it again.
- Never in Recovery Mode (`isDefaultsOnlyBoot`).
- Never while the network engine waits for consent. The native dialog asks first.
- Does not open if Discord lacks `Modal`, `getHeaderTextButton`, or `ModalActionCreators`.
- Changes nothing by itself. Every change is a choice the user makes on a step.
- The network step keeps the native dialog's facts and "Only turn this on where you're allowed to".
- Settings > Veylcord > Actions gets a "Setup guide" row that opens it again.

## Steps

1. Welcome: logo, what Veylcord adds, Get started or Skip setup.
2. Theme: cards with the colors of each built-in theme. Applies at once.
3. Plugins: switches for Silent Typing, No Reply Mention, and Clean Links.
4. Network: Android only, when the engine runs. Switch for the engine.
5. Done: summary, support server, Restart now if the theme changed.

## Tasks

- [x] `src/onboarding/storage.ts`: read and write the state file.
- [x] `src/onboarding/steps.ts`: the steps to show.
- [x] `src/onboarding/modal.ts` and `src/onboarding/OnboardingModal.tsx`: the modal and its steps.
- [x] `src/onboarding/index.ts`: open after `CONNECTION_OPEN`, export `openOnboarding`.
- [x] Import from `src/start.ts`.
- [x] Settings row `VeylcordSetupGuide`.
- [x] Tests in `src/onboarding/tests/`.
- [x] `deno run build`, biome, typecheck, `deno run test`.
