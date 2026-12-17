import { sendNativeColors } from './store'

/** Late, as Discord has more important things to do when it starts. */
const NativeColorsDelay = 5000

setTimeout(() => {
    sendNativeColors().catch(e =>
        console.error('Failed to send the colors to the app', e),
    )
}, NativeColorsDelay)
