import {
    existsSync,
    getConstants,
    readFileSync,
    writeFile,
} from '@veylcord/modules/native/fs'

/** `shown` stays when the app closes before the user finishes or skips. */
export type OnboardingResult = 'shown' | 'finished' | 'skipped'

export interface OnboardingState {
    format: 1
    result: OnboardingResult
    /** When the guide opened for the first time. */
    shownAt: number
}

const getPath = () => `${getConstants().files}/veylcord/onboarding.json`

/** Returns whether the guide opened before. Counts an unreadable file as opened. */
export function wasOnboardingShown() {
    try {
        return existsSync(getPath())
    } catch {
        return true
    }
}

/** Returns the saved state, or `null` if there is none or it is broken. */
export function readOnboardingState(): OnboardingState | null {
    try {
        const path = getPath()
        if (!existsSync(path)) return null

        const saved: Partial<OnboardingState> = JSON.parse(readFileSync(path))
        if (
            saved?.format !== 1 ||
            typeof saved.shownAt !== 'number' ||
            !['shown', 'finished', 'skipped'].includes(saved.result!)
        )
            return null

        return saved as OnboardingState
    } catch {
        return null
    }
}

/** Saves the result. Keeps the time of the first opening. */
export async function saveOnboardingResult(
    result: OnboardingResult,
    now = Date.now(),
) {
    const state: OnboardingState = {
        format: 1,
        result,
        shownAt: readOnboardingState()?.shownAt ?? now,
    }

    await writeFile(getPath(), JSON.stringify(state))
}
