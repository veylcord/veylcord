import { afterEach, describe, expect, test, vi } from 'vitest'
import { announce, createMessage, createSender } from './announce'
import type { Announced, Repository } from './announce'

const listing = (version = '1.0.0', change: object = {}) => ({
    name: 'Hello',
    description: 'Says hello.',
    author: 'jane <123456789012345678> (https://example.com "Site")',
    channels: { latest: version },
    versions: {
        [version]: { url: `https://example.com/hello-${version}.zip` },
    },
    ...change,
})

/** Runs {@link announce}, returning the headings of the sent messages. */
async function run(plugins: Repository['plugins'], announced: Announced) {
    const sent: string[] = []
    await announce({ plugins }, announced, async (message: any) => {
        const [{ author, title }] = message.embeds
        sent.push(`${author.name}: ${title}`)
    })
    return sent
}

describe('announce', () => {
    test('sends new plugins and updates once', async () => {
        const announced: Announced = {}
        const a = listing('1.0.0', { name: 'A' })
        const b = listing('1.0.0', { name: 'B' })

        expect(await run({ a, b }, announced)).toEqual([
            'New plugin: A',
            'New plugin: B',
        ])
        expect(await run({ a, b }, announced)).toEqual([])

        const update = listing('1.0.1', { name: 'A' })
        expect(await run({ a: update, b }, announced)).toEqual([
            'Plugin update: A',
        ])
        expect(announced).toEqual({ a: ['1.0.0', '1.0.1'], b: ['1.0.0'] })
    })

    test('stays silent for a version that was sent before', async () => {
        const announced = { a: ['1.0.0', '1.0.1'] }
        expect(await run({ a: listing('1.0.0') }, announced)).toEqual([])
        // Removed and added again
        expect(await run({}, announced)).toEqual([])
        expect(await run({ a: listing('1.0.1') }, announced)).toEqual([])
    })

    test('only sends the rest after a failure', async () => {
        const announced: Announced = {}
        const plugins = { a: listing(), b: listing() }
        const send = vi
            .fn()
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new Error('down'))

        await expect(announce({ plugins }, announced, send)).rejects.toThrow()
        expect(announced).toEqual({ a: ['1.0.0'] })
        expect(await run(plugins, announced)).toHaveLength(1)
    })
})

describe('createMessage', () => {
    test('shows what people need', () => {
        const { embeds, allowed_mentions } = createMessage(
            listing('1.2.0', { contributors: ['joe'] }),
            false,
        )
        expect(allowed_mentions).toEqual({ parse: [] })
        expect(embeds).toEqual([
            {
                author: { name: 'New plugin' },
                title: 'Hello',
                description: 'Says hello.',
                color: 0xff5c35,
                fields: [
                    { name: 'Author', value: 'jane, joe', inline: true },
                    { name: 'Version', value: '1.2.0', inline: true },
                    {
                        name: 'Install',
                        value: expect.stringContaining(
                            '(https://example.com/hello-1.2.0.zip)',
                        ),
                    },
                ],
            },
        ])
    })

    test('works without the optional parts', () => {
        const { embeds } = createMessage(
            listing('1.0.0', { author: undefined, description: undefined }),
            true,
        )
        expect(embeds[0].description).toBeUndefined()
        expect(embeds[0].fields.map(field => field.name)).toEqual([
            'Version',
            'Install',
        ])
    })

    test('shows formatting and links as plain text', () => {
        const { embeds } = createMessage(
            listing('1.0.0', {
                name: 'my_plugin_2',
                description: '[Nitro](https://example.com) <@1> **free**',
            }),
            false,
        )
        expect(embeds[0].title).toBe('my\\_plugin\\_2')
        expect(embeds[0].description).toBe(
            '\\[Nitro\\](https://example.com) \\<@1\\> \\*\\*free\\*\\*',
        )
    })

    test("stays within Discord's limits", () => {
        const { embeds } = createMessage(
            listing('1.0.0', {
                name: '_'.repeat(300),
                description: 'a'.repeat(5000),
            }),
            false,
        )
        expect(embeds[0].title.length).toBeLessThanOrEqual(256)
        expect(embeds[0].title).toMatch(/_…$/)
        expect(embeds[0].description).toHaveLength(4096)
    })
})

describe('createSender', () => {
    const Webhook = 'https://discord.com/api/webhooks/1/secret_Token-1'
    const reply = (status: number, body = '', headers = {}) =>
        new Response(body || null, { status, headers })

    function mockFetch(...replies: (Response | Error)[]) {
        const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
            const next = replies.shift()!
            if (next instanceof Error) throw next
            return next
        })
        vi.stubGlobal('fetch', fetch)
        return fetch
    }

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    test('sends to the webhook', async () => {
        const fetch = mockFetch(reply(200, '{}'))
        await createSender(Webhook)({ content: 'hi' })

        expect(fetch).toHaveBeenCalledOnce()
        const [url, init] = fetch.mock.calls[0]
        expect(url).toBe(`${Webhook}?wait=true`)
        expect(init).toMatchObject({ method: 'POST', body: '{"content":"hi"}' })
    })

    test('waits when Discord asks for it', async () => {
        const fetch = mockFetch(
            reply(429, '{}', { 'Retry-After': '2' }),
            reply(204),
        )
        const wait = vi.fn(async () => {})
        await createSender(Webhook, wait)({})

        expect(wait).toHaveBeenCalledExactlyOnceWith(2000)
        expect(fetch).toHaveBeenCalledTimes(2)
    })

    test('gives up at some point', async () => {
        const fetch = mockFetch(
            ...Array.from({ length: 9 }, () => reply(429, 'slow down')),
        )
        await expect(createSender(Webhook, async () => {})({})).rejects.toThrow(
            'Discord: 429 slow down',
        )
        expect(fetch).toHaveBeenCalledTimes(5)
    })

    test('never shows the address of the webhook', async () => {
        mockFetch(new Error(`fetch failed: ${Webhook}`), reply(404, 'Unknown'))
        const send = createSender(Webhook)
        await expect(send({})).rejects.toThrow(/^Could not connect to Discord$/)
        await expect(send({})).rejects.toThrow(/^Discord: 404 Unknown$/)

        for (const url of [
            '',
            'https://example.com/api/webhooks/1/secret',
            'https://discord.com.example.com/api/webhooks/1/secret',
            'http://discord.com/api/webhooks/1/secret',
        ])
            expect(() => createSender(url)).toThrow(
                /^The webhook must be an address of a Discord webhook$/,
            )
    })
})
