import appointmentModel from '../models/appointmentModel.js'

export function normalizeSlot(slotDate, slotTime) {
    const dateParts = typeof slotDate === 'string' && /^(\d{1,2})_(\d{1,2})_(\d{4})$/.exec(slotDate)
    const timeParts = typeof slotTime === 'string' && /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(slotTime.trim())
    if (!dateParts || !timeParts) return null

    const [, dayText, monthText, yearText] = dateParts
    const [day, month, year] = [dayText, monthText, yearText].map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return null
    }

    const [, hourText, minute, meridiem] = timeParts
    let hour = Number(hourText)
    if (Number(minute) > 59 || (meridiem ? hour < 1 || hour > 12 : hour > 23)) return null
    if (meridiem) hour = hour % 12 + (meridiem.toLowerCase() === 'pm' ? 12 : 0)

    const time = String(hour).padStart(2, '0') + ':' + minute
    return {
        date: [day, month, year].join('_'),
        time,
        key: date.toISOString().slice(0, 10) + 'T' + time
    }
}

export async function prepareAppointmentStorage() {
    const legacy = { cancelled: { $ne: true }, slotKey: { $exists: false } }
    const rows = appointmentModel.find(legacy).select('_id slotDate slotTime').lean().cursor()
    for await (const row of rows) {
        const slot = normalizeSlot(row.slotDate, row.slotTime)
        if (!slot) throw new Error('Cannot normalize the date or time for appointment ' + row._id)
        await appointmentModel.updateOne({ _id: row._id, ...legacy }, {
            $set: { slotDate: slot.date, slotKey: slot.key, cancelled: false }
        })
    }
    await appointmentModel.createIndexes()
}

export async function cancelActiveAppointment(appointmentId, owner) {
    const selector = { _id: appointmentId, ...owner }
    const update = await appointmentModel.updateOne(
        { ...selector, cancelled: false, isCompleted: { $ne: true } },
        { $set: { cancelled: true } }
    )
    if (update.modifiedCount) return true

    // A repeated cancellation leaves the original booking cancelled even if its slot is rebooked.
    return Boolean(await appointmentModel.exists({ ...selector, cancelled: true }))
}

export async function findOwnedAppointment(appointmentId, owner) {
    return appointmentModel.findOne({ _id: appointmentId, ...owner })
}

export async function markAppointmentPaidForOwner(appointmentId, userId) {
    return appointmentModel.findOneAndUpdate(
        { _id: appointmentId, userId, cancelled: false },
        { $set: { payment: true } }
    )
}
