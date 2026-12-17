import { existsSync } from 'fs'
import { readFile, writeFile } from 'fs/promises'
import { getPluginContributorName } from '../../lib/plugins/src/utils'

// Runs in the Plugins workflow, see docs/plugins.md

const MaxAttempts = 5
const Color = 0xff5c35

const WebhookRegex =
    /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/

/** What this needs from the `index.json` of a plugin repository. */
export interface Repository {
    plugins: Record<string, Listing>
}

interface Listing {
    name: string
    description?: string
    author?: string
    contributors?: string[]
    channels: { latest: string }
    versions: Record<string, { url: string }>
}

/** The versions already in the channel, by plugin ID. */
export type Announced = Record<string, string[]>

type Send = (message: object) => Promise<void>

/**
 * Sends a message for every plugin version that isn't in the channel yet.
 *
 * @param announced Gets every version right after its message was sent, so a later failure never repeats it.
 * @returns How many messages were sent.
 */
export async function announce(
    { plugins }: Repository,
    announced: Announced,
    send: Send,
): Promise<number> {
    let sent = 0

    for (const [id, plugin] of Object.entries(plugins)) {
        const known = announced[id] ?? []
        const { latest } = plugin.channels
        if (known.includes(latest)) continue

        await send(createMessage(plugin, known.length > 0))
        announced[id] = [...known, latest]
        sent++
    }

    return sent
}

export function createMessage(plugin: Listing, isUpdate: boolean) {
    const { name, description, author, contributors = [], channels } = plugin
    const { url } = plugin.versions[channels.latest]
    const people = [author ?? [], contributors]
        .flat()
        .map(getPluginContributorName)

    const fields = [
        { name: 'Version', value: channels.latest, inline: true },
        {
            name: 'Install',
            value: `In Veylcord, open **Settings** > **Plugins**, tap **+**, and search for it.\n[Download the ZIP file](${url})`,
        },
    ]
    if (people.length)
        fields.unshift({
            name: 'Author',
            value: escapeText(people.join(', '), 1024),
            inline: true,
        })

    return {
        embeds: [
            {
                author: { name: isUpdate ? 'Plugin update' : 'New plugin' },
                title: escapeText(name, 256),
                description: description && escapeText(description, 4096),
                color: Color,
                fields,
            },
        ],
        // Nothing that a plugin's author writes can ping anyone
        allowed_mentions: { parse: [] },
    }
}

/** Shows text from a manifest as it is, within Discord's limits. */
function escapeText(text: string, max: number) {
    const escaped = text.replace(/[\\*_~`|[\]<>]/g, '\\$&')
    if (escaped.length <= max) return escaped
    return `${escaped.slice(0, max - 1).replace(/\\+$/, '')}…`
}

/** Creates a function that sends messages to a channel's webhook. */
export function createSender(
    webhook: string,
    wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms)),
): Send {
    // Never in an error, as anyone who has the address can write in the channel
    if (!WebhookRegex.test(webhook))
        throw new Error('The webhook must be an address of a Discord webhook')

    return async message => {
        for (let attempt = 1; ; attempt++) {
            // With "wait", Discord answers after the message is in the channel
            const response = await fetch(`${webhook}?wait=true`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(message),
            }).catch(() => {
                throw new Error('Could not connect to Discord')
            })
            const body = await response.text()
            if (response.ok) return

            if (response.status !== 429 || attempt === MaxAttempts)
                throw new Error(`Discord: ${response.status} ${body}`)

            const seconds = Number(response.headers.get('Retry-After')) || 1
            await wait(seconds * 1000)
        }
    }
}

async function main([indexFile, announcedFile, outFile]: string[]) {
    if (!outFile)
        throw new Error(
            'Usage: announce.ts <index> <announced> <new announced>',
        )

    const send = createSender(process.env.DISCORD_PLUGINS_WEBHOOK?.trim() ?? '')
    const index = JSON.parse(await readFile(indexFile, 'utf8'))
    const announced: Announced = existsSync(announcedFile)
        ? JSON.parse(await readFile(announcedFile, 'utf8'))
        : {}
    const before = JSON.stringify(announced)

    try {
        const sent = await announce(index, announced, send)
        console.info(`Sent ${sent} message(s) to Discord`)
    } finally {
        // Also after a failure, so the next run only sends the rest
        if (JSON.stringify(announced) !== before)
            await writeFile(outFile, `${JSON.stringify(announced, null, 2)}\n`)
    }
}

if (import.meta.main)
    main(process.argv.slice(2)).catch(error => {
        console.error(error.message)
        process.exitCode = 1
    })
