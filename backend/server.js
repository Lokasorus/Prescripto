import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import connectDB from './config/mongodb.js'
import connectCloudinary from './config/cloudinary.js'
import adminRouter from './routes/adminRoute.js'
import doctorRouter from './routes/doctorRoute.js'
import userRouter from './routes/userRoute.js'
import { connectRedis } from './config/redis.js'
import { prepareAppointmentStorage } from './services/appointments.js'

//app config

const app = express()
const port = process.env.PORT || 4000;
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0)
if (!Number.isSafeInteger(proxyHops) || proxyHops < 0) throw new Error('Invalid TRUST_PROXY_HOPS')
if (proxyHops) app.set('trust proxy', proxyHops)

connectCloudinary()

//middlewares
app.use(express.json()) //it will act as middleware, whenever we make any request then the request will pas using this mehtod

// CORS configuration - temporarily allow all origins for debugging
app.use(cors({
    origin: true, // Allow all origins temporarily
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'token', 'aToken', 'dToken']
})) //allow the frontend to connect with the backend

// api endpoints

app.use('/api/admin', adminRouter)
app.use('/api/doctor', doctorRouter)
app.use('/api/user', userRouter)

// localhost:4000/api/admin

app.get('/', (req, res)=>{
    res.send('API WORKING ')
} )

await connectDB()
await prepareAppointmentStorage()
void connectRedis().catch(() => console.error('Prescripto could not initialize Redis'))
app.listen(port, () => console.log("Server Started", port))


