import type { HexColor } from './types'

/**
 * A color in OKLab, where the same step in lightness looks the same for every hue.
 *
 * https://bottosson.github.io/posts/oklab/
 */
export interface Oklab {
    /** From 0 (black) to 1 (white). */
    l: number
    a: number
    b: number
}

/** Ignores transparency. */
export function toOklab(hex: HexColor): Oklab {
    const [r, g, b] = toLinearRgb(hex)

    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)

    return {
        l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
        a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    }
}

/** Screens can't show every color, so this makes it less colorful where needed. */
export function toHex({ l, a, b }: Oklab): HexColor {
    const lightness = Math.min(1, Math.max(0, l))

    let rgb = toRgb(lightness, a, b)
    if (!isDisplayable(rgb)) {
        let low = 0
        let high = 1
        for (let i = 0; i < 12; i++) {
            const middle = (low + high) / 2
            if (isDisplayable(toRgb(lightness, a * middle, b * middle)))
                low = middle
            else high = middle
        }
        rgb = toRgb(lightness, a * low, b * low)
    }

    return `#${rgb.map(toHexChannel).join('')}`
}

/** How far apart two colors are in brightness, from 1 to 21 (WCAG). */
export function getContrast(first: HexColor, second: HexColor): number {
    const [a, b] = [getLuminance(first), getLuminance(second)]
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function getLuminance(hex: HexColor): number {
    const [r, g, b] = toLinearRgb(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

type Rgb = [r: number, g: number, b: number]

function toLinearRgb(hex: HexColor): Rgb {
    const read = (start: number) => {
        const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
        return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4
    }

    return [read(1), read(3), read(5)]
}

function toRgb(lightness: number, a: number, b: number): Rgb {
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3

    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
}

const isDisplayable = (rgb: Rgb) => rgb.every(c => c > -0.0005 && c < 1.0005)

function toHexChannel(linear: number): string {
    const value =
        linear <= 0.0031308
            ? linear * 12.92
            : 1.055 * linear ** (1 / 2.4) - 0.055

    return Math.round(Math.min(1, Math.max(0, value)) * 255)
        .toString(16)
        .padStart(2, '0')
}
