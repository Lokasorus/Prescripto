import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'

let mongo

export async function startTestDatabase() {
    if (mongoose.connection.readyState !== 0) {
        throw new Error('Tests require Mongoose to be disconnected before setup')
    }

    const instance = await MongoMemoryServer.create({
        binary: { version: '8.0.12' }
    })
    const uri = instance.getUri('prescripto_test')
    const parsedUri = new URL(uri)

    if (
        !['127.0.0.1', 'localhost'].includes(parsedUri.hostname) ||
        !parsedUri.port ||
        parsedUri.port === '27017' ||
        parsedUri.pathname !== '/prescripto_test'
    ) {
        await instance.stop()
        throw new Error('Refusing to connect tests to a non-isolated MongoDB URI')
    }

    try {
        await mongoose.connect(uri)
        const { prepareAppointmentStorage } = await import('../../services/appointments.js')
        await prepareAppointmentStorage()
        mongo = instance
    } catch (error) {
        await mongoose.disconnect()
        await instance.stop()
        throw error
    }
}

export async function clearTestDatabase() {
    await Promise.all(
        Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({}))
    )
}

export async function stopTestDatabase() {
    await mongoose.disconnect()
    const instance = mongo
    mongo = undefined
    await instance?.stop()
}
