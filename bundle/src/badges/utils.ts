import { cloneElement, isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'

export type AnyElement = ReactElement<Record<string, any>>

/** Returns the element to show instead, or `undefined` to look inside. */
export type ElementReplacer = (element: AnyElement) => AnyElement | undefined

/**
 * Replaces elements in what a component of Discord rendered.
 *
 * These badges can't be turned off, so if anything fails, this returns Discord's own output.
 */
export function replaceElements(
    rendered: ReactNode,
    replace: ElementReplacer,
): ReactNode {
    try {
        return replaceIn(rendered, replace)
    } catch (e) {
        console.error('Failed to add a badge', e)
        return rendered
    }
}

function replaceIn(node: ReactNode, replace: ElementReplacer): ReactNode {
    if (Array.isArray(node)) {
        const next = node.map(child => replaceIn(child, replace))
        return next.some((child, i) => child !== node[i]) ? next : node
    }

    if (!isValidElement<Record<string, any>>(node)) return node

    const replacement = replace(node)
    if (replacement) return replacement

    const { children } = node.props
    const next = replaceIn(children, replace)

    return next === children ? node : cloneElement(node, { children: next })
}
