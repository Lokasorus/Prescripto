import bcrypt from 'bcrypt'
import appointmentModel from '../../models/appointmentModel.js'
import doctorModel from '../../models/doctorModel.js'
import userModel from '../../models/userModel.js'
import { normalizeSlot } from '../../services/appointments.js'

export async function createUser(overrides = {}) {
    const {
        password = 'patient-password',
        name = 'Test Patient',
        email = `patient-${Date.now()}-${Math.random()}@example.test`,
        ...fields
    } = overrides
    return userModel.create({
        password: await bcrypt.hash(password, 4),
        name,
        email,
        ...fields
    })
}

export async function createDoctor(overrides = {}) {
    const {
        password = 'doctor-password',
        name = 'Test Doctor',
        email = `doctor-${Date.now()}-${Math.random()}@example.test`,
        ...fields
    } = overrides
    return doctorModel.create({
        password: await bcrypt.hash(password, 4),
        name,
        email,
        image: 'https://example.test/doctor.png',
        speciality: 'General physician',
        degree: 'MBBS',
        experience: '3 years',
        about: 'Test doctor profile',
        available: true,
        fee: 100,
        address: { line1: 'Test Street', line2: '' },
        date: Date.now(),
        ...fields
    })
}

export async function createAppointment({
    user,
    doctor,
    slotDate = '7_1_2027',
    slotTime = '10:00 am',
    cancelled = false,
    isCompleted = false,
    payment = false
}) {
    const slot = normalizeSlot(slotDate, slotTime)
    if (!slot) throw new Error('Fixture requires a valid appointment slot')

    return appointmentModel.create({
        userId: String(user._id),
        docId: String(doctor._id),
        slotDate: slot.date,
        slotTime: slot.time,
        slotKey: slot.key,
        userData: { _id: user._id, name: user.name },
        docData: { _id: doctor._id, name: doctor.name },
        amount: doctor.fee,
        date: Date.now(),
        cancelled,
        isCompleted,
        payment
    })
}
