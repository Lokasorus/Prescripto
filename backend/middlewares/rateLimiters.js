import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

const rateLimitResponse = {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Too many requests. Please try again later.'
}

const createRateLimiter = ({ windowMs, limit, keyGenerator }) => rateLimit({
    windowMs,
    limit,
    keyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json(rateLimitResponse)
})

const authenticatedKey = req => {
    const { userId, docId, role } = req.auth ?? {}

    if (userId) return `user:${userId}`
    if (docId) return `doctor:${docId}`
    if (role === 'admin') return `admin:${ipKeyGenerator(req.ip)}`

    throw new Error('Authenticated rate limiter requires a verified identity')
}

export const globalApiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 300
})

export const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20
})

export const authenticatedApiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 120,
    keyGenerator: authenticatedKey
})

export const uploadLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    limit: 5,
    keyGenerator: authenticatedKey
})
