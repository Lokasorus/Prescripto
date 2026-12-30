import mongoose from 'mongoose'

const connectDB = async () => {
    if (!process.env.MONGODB_URI) {
        throw new Error('MONGODB_URI is missing')
    }

    // Existing deployments may use a different database on the same cluster.
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'prescripto'

    mongoose.connection.on('connected', () => {
        console.log(`Database Connected (${mongoose.connection.name})`)
    })

    await mongoose.connect(process.env.MONGODB_URI, { dbName })
}

export default connectDB
