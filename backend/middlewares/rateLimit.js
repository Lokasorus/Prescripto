import { createHash } from 'node:crypto'
import { ipKeyGenerator } from 'express-rate-limit'
import { readyRedis, redisKey } from '../config/redis.js'

const increment = `
    local count = redis.call('INCR', KEYS[1])
    if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
    return {count, redis.call('PTTL', KEYS[1])}
`

function fixedWindow(name, limit, windowMs, identify) {
    const localCounts = new Map()
    return async (req, res, next) => {
        const key = redisKey('limit:' + name + ':' + createHash('sha256').update(identify(req)).digest('hex'))
        let count, remainingMs
        try {
            if (process.env.REDIS_URL) {
                const redis = readyRedis()
                if (!redis) throw new Error('Distributed rate limiter is unavailable')
                const result = await redis.eval(increment, {
                    keys: [key], arguments: [String(windowMs)]
                })
                count = result[0]
                remainingMs = result[1]
            } else {
                // Single-process fallback for local installs that have no Redis configured.
                const now = Date.now()
                let entry = localCounts.get(key)
                if (!entry || entry.expiresAt <= now) {
                    if (localCounts.size >= 10000) {
                        for (const [storedKey, stored] of localCounts) {
                            if (stored.expiresAt <= now) localCounts.delete(storedKey)
                        }
                        if (localCounts.size >= 10000) return res.status(503).json({ success: false, message: 'Try again shortly' })
                    }
                    entry = { count: 0, expiresAt: now + windowMs }
                    localCounts.set(key, entry)
                }
                count = ++entry.count
                remainingMs = entry.expiresAt - now
            }
        } catch {
            return res.status(503).json({ success: false, message: 'Please try again shortly' })
        }

        if (count <= limit) return next()
        res.set('Retry-After', String(Math.max(1, Math.ceil(remainingMs / 1000))))
        return res.status(429).json({ success: false, message: 'Too many requests. Please try again later.' })
    }
}

export const limitAuth = fixedWindow('auth', 10, 60000, (req) => ipKeyGenerator(req.ip))
export const limitBookings = fixedWindow('booking', 8, 60000, (req) => String(req.body.userId))
