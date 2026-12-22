import { readyRedis, redisKey } from '../config/redis.js'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'

const ttlSeconds = 15
const entryKey = () => redisKey('{doctor-directory}:data')
const generationKey = () => redisKey('{doctor-directory}:generation')
const cacheIfCurrent = `
    local generation = redis.call('GET', KEYS[1]) or '0'
    if generation == ARGV[1] then
        return redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
    end
`
const invalidate = `
    redis.call('INCR', KEYS[1])
    return redis.call('DEL', KEYS[2])
`

export async function invalidateDoctorDirectory() {
    try {
        await readyRedis()?.eval(invalidate, { keys: [generationKey(), entryKey()] })
    } catch {
        console.warn('Prescripto could not invalidate the doctor directory cache')
    }
}

export async function listPublicDoctors() {
    let generation
    try {
        const redis = readyRedis()
        if (redis) {
            const [current, cached] = await redis.mGet([generationKey(), entryKey()])
            if (cached) return { doctors: JSON.parse(cached), cache: 'HIT' }
            generation = current ?? '0'
        }
    } catch {
        // The public directory is still available from MongoDB.
    }

    // Include yesterday in UTC so a grower's current local day is covered in any time zone.
    const firstDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
    const [doctors, appointments] = await Promise.all([
        doctorModel.find({}).select('name image speciality degree experience about available fee address date').lean(),
        appointmentModel.find({ cancelled: false, slotKey: { $gte: firstDate } })
            .select('docId slotDate slotTime slotKey -_id').lean()
    ])
    const calendar = new Map(doctors.map((doctor) => {
        doctor.slots_booked = {}
        return [String(doctor._id), doctor.slots_booked]
    }))
    for (const { docId, slotDate, slotTime, slotKey } of appointments) {
        const slots = calendar.get(docId)
        if (slots) {
            const times = slots[slotDate] ??= []
            times.push(...new Set([slotKey.slice(-5), slotTime]))
        }
    }

    if (generation !== undefined) {
        try {
            await readyRedis()?.eval(cacheIfCurrent, {
                keys: [generationKey(), entryKey()],
                arguments: [generation, JSON.stringify(doctors), String(ttlSeconds)]
            })
        } catch {
            // The response is usable even when Redis cannot cache it.
        }
    }
    return { doctors, cache: generation === undefined ? 'BYPASS' : 'MISS' }
}
