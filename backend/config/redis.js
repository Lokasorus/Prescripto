import { createClient } from 'redis'

let client

export function redisKey(key) {
    return (process.env.REDIS_KEY_PREFIX || 'prescripto') + ':' + key
}

export async function connectRedis() {
    if (!process.env.REDIS_URL || client) return
    client = createClient({
        url: process.env.REDIS_URL,
        disableOfflineQueue: true,
        socket: { connectTimeout: 1000 }
    })
    client.on('error', () => console.warn('Prescripto Redis connection error'))
    await client.connect()
}

export function readyRedis() {
    return client?.isReady ? client.withCommandOptions({ abortSignal: AbortSignal.timeout(300) }) : null
}

export async function closeRedis() {
    if (client?.isOpen) client.destroy()
    client = undefined
}
