import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import adminRouter from '../../routes/adminRoute.js'
import doctorRouter from '../../routes/doctorRoute.js'
import userRouter from '../../routes/userRoute.js'
import { globalApiLimiter } from '../../middlewares/rateLimiters.js'

export function createTestApp() {
    const app = express()
    const allowedOrigins = [
        ...(process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean),
        process.env.FRONTEND_URL,
        process.env.ADMIN_URL
    ].filter(Boolean)
    const allowedOriginPatterns = [...allowedOrigins, /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]
    const isAllowedOrigin = origin => allowedOriginPatterns.some(allowed =>
        typeof allowed === 'string' ? allowed === origin : allowed.test(origin)
    )

    app.use((req, res, next) => {
        const origin = req.get('Origin')
        if (origin && !isAllowedOrigin(origin)) {
            return res.status(403).json({ success: false, message: 'Origin not allowed' })
        }
        next()
    })
    app.use(cors({
        origin: allowedOriginPatterns,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type'],
        exposedHeaders: ['Retry-After', 'RateLimit', 'RateLimit-Policy']
    }))
    app.use('/api', globalApiLimiter)
    app.use(express.json())
    app.use(cookieParser())
    app.use('/api/admin', adminRouter)
    app.use('/api/doctor', doctorRouter)
    app.use('/api/user', userRouter)
    app.get('/', (req, res) => res.send('API WORKING'))

    return app
}
