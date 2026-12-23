
import express from 'express'
import cors from 'cors'
import 'dotenv/config'

import connectDB from './config/mongodb.js'
import connectCloudinary from './config/cloudinary.js'

import adminRouter from './routes/adminRoute.js'
import doctorRouter from './routes/doctorRoute.js'
import userRouter from './routes/userRoute.js'

const app = express()
const port = process.env.PORT || 4000

// Trust proxy configuration
// For future Use: If the app is behind a proxy (like Nginx or Heroku), you can set TRUST_PROXY_HOPS to the number of proxies in front of your app.
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0)

if (!Number.isSafeInteger(proxyHops) || proxyHops < 0) {
    throw new Error('Invalid TRUST_PROXY_HOPS')
}

if (proxyHops) {
    app.set('trust proxy', proxyHops)
}

// Middlewares
app.use(express.json())

app.use(cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'token', 'aToken', 'dToken']
}))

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
