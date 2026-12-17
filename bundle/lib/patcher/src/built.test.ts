import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import { describe, expect, test } from 'vitest'
import hermesSwcPlugin from '../../../scripts/plugins/hermes-swc'

/** Patcher with the same syntax transforms as the shipped bundle. */
async function buildPatcher(): Promise<typeof import('./index')> {
    const bundle = await rolldown({
        input: fileURLToPath(new URL('./index.ts', import.meta.url)),
        plugins: [hermesSwcPlugin()],
    })
    const { output } = await bundle.generate({
        format: 'iife',
        name: 'patcher',
        minify: true,
        keepNames: true,
    })
    await bundle.close()

    return new Function(`"use strict";${output[0].code}return patcher`)()
}

const { after, before, instead } = await buildPatcher()

describe('Built patcher', () => {
    const kinds: Record<string, (text: string) => unknown> = {
        arrow: text => [text],
        method: {
            fn(text: string) {
                return [text]
            },
        }.fn,
        async: async text => [text],
        bound: ((text: string) => [text]).bind(undefined),
        // biome-ignore lint/complexity/useArrowFunction: We need a function that has a prototype
        function: function (text) {
            return [text]
        },
    }
    const add = {
        before: (parent: { fn: any }, text: string) =>
            before(parent, 'fn', ([arg]) => [arg + text]),
        after: (parent: { fn: any }, text: string) =>
            after(parent, 'fn', async result => [(await result)[0] + text]),
        instead: (parent: { fn: any }, text: string) =>
            instead(parent, 'fn', ([arg], original) => original(arg + text)),
    }
    const hooks = Object.keys(add) as (keyof typeof add)[]

    for (const [name, fn] of Object.entries(kinds)) {
        for (const first of hooks)
            for (const second of hooks)
                test(`${first} and ${second} should both run on ${name}`, async () => {
                    const parent = { fn }
                    const unpatches = [
                        add[first](parent, '1'),
                        add[second](parent, '2'),
                    ]

                    const [text] = (await parent.fn('')) as [string]
                    expect([...text].sort()).toEqual(['1', '2'])

                    for (const unpatch of unpatches) unpatch()
                    expect(parent.fn).toBe(fn)
                })

        test(`patched ${name} should have the same properties`, () => {
            const parent = { fn }
            before(parent, 'fn', args => args)

            expect(Reflect.ownKeys(parent.fn)).toEqual(Reflect.ownKeys(fn))
            expect('prototype' in parent.fn).toBe('prototype' in fn)
        })

        test(`patched ${name} should be patchable on another object`, async () => {
            const parent: { fn: any } = { fn }
            add.before(parent, '1')
            const other = { fn: parent.fn }
            add.instead(other, '2')

            expect(await other.fn('')).toEqual(['21'])
            expect(await parent.fn('')).toEqual(['1'])
        })
    }
})
