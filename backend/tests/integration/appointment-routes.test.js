import '../helpers/environment.js'

import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'
import request from 'supertest'
import appointmentModel from '../../models/appointmentModel.js'
import { authCookieNames } from '../../utils/authCookie.js'
import { createAuthCookie } from '../helpers/auth.js'
import { createTestApp } from '../helpers/app.js'
import { createAppointment, createDoctor, createUser } from '../helpers/fixtures.js'
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../helpers/database.js'
import { markAppointmentPaidForOwner } from '../../services/appointments.js'

let app

before(async () => {
    await startTestDatabase()
    app = createTestApp()
})

beforeEach(clearTestDatabase)

after(stopTestDatabase)

test('patient can book an available doctor at a valid half-hour slot', async () => {
    const patient = await createUser()
    const doctor = await createDoctor()

    const response = await request(app)
        .post('/api/user/book-appointment')
        .set('Cookie', createAuthCookie('user', patient._id))
        .send({ docId: String(doctor._id), slotDate: '7_1_2027', slotTime: '10:30 am' })

    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
    const appointment = await appointmentModel.findOne({ userId: String(patient._id) })
    assert.ok(appointment)
    assert.equal(appointment.docId, String(doctor._id))
    assert.equal(appointment.slotTime, '10:30')
    assert.equal(appointment.slotKey, '2027-01-07T10:30')
})

test('booking rejects invalid dates, malformed times, and non-half-hour slots', async () => {
    const patient = await createUser()
    const doctor = await createDoctor()
    const cookie = createAuthCookie('user', patient._id)

    for (const slot of [
        { slotDate: '31_2_2027', slotTime: '10:00 am' },
        { slotDate: '7_1_2027', slotTime: '25:00' },
        { slotDate: '7_1_2027', slotTime: '10:15 am' }
    ]) {
        const response = await request(app)
            .post('/api/user/book-appointment')
            .set('Cookie', cookie)
            .send({ docId: String(doctor._id), ...slot })
        assert.equal(response.status, 400)
    }

    assert.equal(await appointmentModel.countDocuments(), 0)
})

test('booking rejects an unavailable doctor and does not persist an appointment', async () => {
    const patient = await createUser()
    const doctor = await createDoctor({ available: false })

    const response = await request(app)
        .post('/api/user/book-appointment')
        .set('Cookie', createAuthCookie('user', patient._id))
        .send({ docId: String(doctor._id), slotDate: '7_1_2027', slotTime: '10:00 am' })

    assert.equal(response.status, 409)
    assert.equal(await appointmentModel.countDocuments(), 0)
})

test('only one active booking can occupy a doctor slot, including concurrent requests', async () => {
    const patientA = await createUser()
    const patientB = await createUser()
    const doctor = await createDoctor()
    const bookingRequest = patient => request(app)
        .post('/api/user/book-appointment')
        .set('Cookie', createAuthCookie('user', patient._id))
        .send({ docId: String(doctor._id), slotDate: '7_1_2027', slotTime: '10:00 am' })

    const responses = await Promise.all([bookingRequest(patientA), bookingRequest(patientB)])
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409])
    assert.equal(await appointmentModel.countDocuments({
        docId: String(doctor._id),
        slotKey: '2027-01-07T10:00',
        cancelled: false
    }), 1)
})

test('patient appointment list is derived from the session, not a supplied user ID', async () => {
    const patientA = await createUser()
    const patientB = await createUser()
    const doctor = await createDoctor()
    const appointmentA = await createAppointment({ user: patientA, doctor, slotTime: '10:00 am' })
    await createAppointment({ user: patientB, doctor, slotTime: '10:30 am' })

    const response = await request(app)
        .get('/api/user/appointments?userId=' + String(patientB._id))
        .set('Cookie', createAuthCookie('user', patientA._id))

    assert.equal(response.status, 200)
    assert.deepEqual(response.body.appointments.map(item => item._id), [String(appointmentA._id)])
})

test('patient cannot cancel another patient appointment or a completed appointment', async () => {
    const patientA = await createUser()
    const patientB = await createUser()
    const doctor = await createDoctor()
    const owned = await createAppointment({ user: patientA, doctor, slotTime: '10:00 am' })
    const completed = await createAppointment({
        user: patientB,
        doctor,
        slotTime: '10:30 am',
        isCompleted: true
    })

    const wrongOwner = await request(app)
        .post('/api/user/cancel-appointment')
        .set('Cookie', createAuthCookie('user', patientB._id))
        .send({ appointmentId: String(owned._id) })
    const completedCancel = await request(app)
        .post('/api/user/cancel-appointment')
        .set('Cookie', createAuthCookie('user', patientB._id))
        .send({ appointmentId: String(completed._id) })

    assert.equal(wrongOwner.status, 409)
    assert.equal(completedCancel.status, 409)
    assert.equal((await appointmentModel.findById(owned._id)).cancelled, false)
    assert.equal((await appointmentModel.findById(completed._id)).cancelled, false)
})

test('doctor appointment list and cancellation are scoped to that doctor', async () => {
    const patient = await createUser()
    const doctorA = await createDoctor()
    const doctorB = await createDoctor()
    const appointmentA = await createAppointment({ user: patient, doctor: doctorA })
    const appointmentB = await createAppointment({ user: patient, doctor: doctorB })

    const list = await request(app)
        .get('/api/doctor/appointments')
        .set('Cookie', createAuthCookie('doctor', doctorA._id))
    assert.equal(list.status, 200)
    assert.deepEqual(list.body.appointments.map(item => item._id), [String(appointmentA._id)])

    const wrongDoctor = await request(app)
        .post('/api/doctor/cancel-appointment')
        .set('Cookie', createAuthCookie('doctor', doctorA._id))
        .send({ appointmentId: String(appointmentB._id) })
    assert.equal(wrongDoctor.status, 409)
    assert.equal((await appointmentModel.findById(appointmentB._id)).cancelled, false)
})

test('doctor cannot complete another doctor appointment', async () => {
    const patient = await createUser()
    const doctorA = await createDoctor()
    const doctorB = await createDoctor()
    const appointment = await createAppointment({ user: patient, doctor: doctorB })

    const response = await request(app)
        .post('/api/doctor/complete-appointment')
        .set('Cookie', createAuthCookie('doctor', doctorA._id))
        .send({ appointmentId: String(appointment._id) })

    assert.equal(response.status, 409)
    assert.equal((await appointmentModel.findById(appointment._id)).isCompleted, false)
})

test('the owner can cancel an appointment repeatedly without changing another booking', async () => {
    const patient = await createUser()
    const doctor = await createDoctor()
    const first = await createAppointment({ user: patient, doctor, slotTime: '10:00 am' })
    const second = await createAppointment({ user: patient, doctor, slotTime: '10:30 am' })
    const cookie = createAuthCookie('user', patient._id)

    for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await request(app)
            .post('/api/user/cancel-appointment')
            .set('Cookie', cookie)
            .send({ appointmentId: String(first._id) })
        assert.equal(response.body.success, true)
    }

    assert.equal((await appointmentModel.findById(first._id)).cancelled, true)
    assert.equal((await appointmentModel.findById(second._id)).cancelled, false)
})

test('payment order requests are restricted to the appointment owner', async () => {
    const owner = await createUser()
    const otherPatient = await createUser()
    const doctor = await createDoctor()
    const appointment = await createAppointment({ user: owner, doctor })

    const wrongOwner = await request(app)
        .post('/api/user/payment-razorpay')
        .set('Cookie', createAuthCookie('user', otherPatient._id))
        .send({ appointmentId: String(appointment._id) })
    assert.equal(wrongOwner.body.success, false)
    assert.match(wrongOwner.body.message, /not found/i)

    const ownerWithoutProviderConfig = await request(app)
        .post('/api/user/payment-razorpay')
        .set('Cookie', createAuthCookie('user', owner._id))
        .send({ appointmentId: String(appointment._id) })
    assert.equal(ownerWithoutProviderConfig.status, 503)
})

test('payment state updates are owner-scoped and do not update cancelled bookings', async () => {
    const owner = await createUser()
    const otherPatient = await createUser()
    const doctor = await createDoctor()
    const payable = await createAppointment({ user: owner, doctor, slotTime: '10:00 am' })
    const cancelled = await createAppointment({
        user: owner,
        doctor,
        slotTime: '10:30 am',
        cancelled: true
    })

    assert.equal(await markAppointmentPaidForOwner(payable._id, String(otherPatient._id)), null)
    assert.equal((await appointmentModel.findById(payable._id)).payment, false)
    assert.ok(await markAppointmentPaidForOwner(payable._id, String(owner._id)))
    assert.equal((await appointmentModel.findById(payable._id)).payment, true)
    assert.equal(await markAppointmentPaidForOwner(cancelled._id, String(owner._id)), null)
    assert.equal((await appointmentModel.findById(cancelled._id)).payment, false)
})
