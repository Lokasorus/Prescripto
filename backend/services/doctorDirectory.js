import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'

export async function listPublicDoctors() {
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

    return doctors
}
