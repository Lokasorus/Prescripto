
import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import 'dotenv/config'

import connectDB from './config/mongodb.js'
import connectCloudinary from './config/cloudinary.js'

import adminRouter from './routes/adminRoute.js'
import doctorRouter from './routes/doctorRoute.js'
import userRouter from './routes/userRoute.js'
import { globalApiLimiter } from './middlewares/rateLimiters.js'

const app = express()
const port = process.env.PORT || 4000
const allowedOrigins = [
    ...(process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean),
    process.env.FRONTEND_URL,
    process.env.ADMIN_URL
].filter(Boolean)
const allowedOriginPatterns = [...allowedOrigins, /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]
const isAllowedOrigin = origin => allowedOriginPatterns.some(allowed =>
    typeof allowed === 'string' ? allowed === origin : allowed.test(origin)
)

// Middlewares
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

// API routes
app.use('/api/admin', adminRouter)
app.use('/api/doctor', doctorRouter)
app.use('/api/user', userRouter)

// Health check
app.get('/', (req, res) => {
    res.send('API WORKING')
})

// Start server
const startServer = async () => {
    try {
        await connectDB()
        await connectCloudinary()

        app.listen(port, () => {
            console.log(`Server started on port ${port}`)
        })
    } catch (error) {
        console.error('Server startup failed:', error)
        process.exit(1)
    }
}

startServer()
