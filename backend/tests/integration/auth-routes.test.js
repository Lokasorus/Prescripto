import '../helpers/environment.js'

import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import userModel from '../../models/userModel.js'
import doctorModel from '../../models/doctorModel.js'
import { authCookieNames, authRoles } from '../../utils/authCookie.js'
import { createAuthCookie, tokenFromLoginResponse } from '../helpers/auth.js'
import { createTestApp } from '../helpers/app.js'
import { createDoctor, createUser } from '../helpers/fixtures.js'
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../helpers/database.js'

let app

before(async () => {
    await startTestDatabase()
    app = createTestApp()
})

beforeEach(clearTestDatabase)

after(stopTestDatabase)

test('patient registration persists a password hash and issues a user-role cookie', async () => {
    const response = await request(app)
        .post('/api/user/register')
        .send({ name: 'New Patient', email: 'new-patient@example.test', password: 'strong-password' })

    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { success: true })
    const stored = await userModel.findOne({ email: 'new-patient@example.test' })
    assert.ok(stored)
    assert.notEqual(stored.password, 'strong-password')
    assert.equal(await bcrypt.compare('strong-password', stored.password), true)

    const signedToken = tokenFromLoginResponse(response, 'user')
    const claims = jwt.verify(signedToken, process.env.JWT_SECRET)
    assert.equal(claims.id, String(stored._id))
    assert.equal(claims.role, authRoles.user)
    assert.match(response.headers['set-cookie'].join(';'), /HttpOnly/i)
})

test('registration rejects invalid data and does not create an account', async () => {
    const response = await request(app)
        .post('/api/user/register')
        .send({ name: 'Invalid Patient', email: 'not-an-email', password: 'short' })

    assert.equal(response.status, 200)
    assert.equal(response.body.success, false)
    assert.equal(await userModel.countDocuments(), 0)
})

test('duplicate patient registration does not create a second account', async t => {
    await createUser({ email: 'duplicate@example.test' })
    t.mock.method(console, 'log', () => {})

    const response = await request(app)
        .post('/api/user/register')
        .send({ name: 'Duplicate', email: 'duplicate@example.test', password: 'strong-password' })

    assert.equal(response.body.success, false)
    assert.equal(await userModel.countDocuments({ email: 'duplicate@example.test' }), 1)
})

test('patient login issues a role-bearing cookie and profile omits the password', async () => {
    await createUser({ email: 'login@example.test', password: 'patient-password' })

    const login = await request(app)
        .post('/api/user/login')
        .send({ email: 'login@example.test', password: 'patient-password' })

    assert.deepEqual(login.body, { success: true })
    const signedToken = tokenFromLoginResponse(login, 'user')
    const claims = jwt.verify(signedToken, process.env.JWT_SECRET)
    assert.equal(claims.role, authRoles.user)

    const profile = await request(app)
        .get('/api/user/get-profile')
        .set('Cookie', `${authCookieNames.user}=${signedToken}`)
    assert.equal(profile.status, 200)
    assert.equal(profile.body.success, true)
    assert.equal('password' in profile.body.userData, false)
})

test('invalid patient credentials do not issue an authentication cookie', async () => {
    await createUser({ email: 'wrong-password@example.test', password: 'correct-password' })

    const response = await request(app)
        .post('/api/user/login')
        .send({ email: 'wrong-password@example.test', password: 'incorrect-password' })

    assert.equal(response.body.success, false)
    assert.equal(response.headers['set-cookie'], undefined)
})

test('doctor and admin login issue distinct roles and restore only matching sessions', async () => {
    const doctor = await createDoctor({ email: 'doctor-login@example.test', password: 'doctor-password' })
    const doctorLogin = await request(app)
        .post('/api/doctor/login')
        .send({ email: 'doctor-login@example.test', password: 'doctor-password' })

    assert.deepEqual(doctorLogin.body, { success: true })
    const doctorToken = tokenFromLoginResponse(doctorLogin, 'doctor')
    const { default: jwt } = await import('jsonwebtoken')
    const doctorClaims = jwt.verify(doctorToken, process.env.JWT_SECRET)
    assert.equal(doctorClaims.id, String(doctor._id))
    assert.equal(doctorClaims.role, authRoles.doctor)

    const doctorSession = await request(app)
        .get('/api/doctor/session')
        .set('Cookie', `${authCookieNames.doctor}=${doctorToken}`)
    assert.equal(doctorSession.status, 200)
    assert.equal(doctorSession.body.success, true)

    const doctorProfile = await request(app)
        .get('/api/doctor/profile')
        .set('Cookie', `${authCookieNames.doctor}=${doctorToken}`)
    assert.equal(doctorProfile.status, 200)
    assert.equal('password' in doctorProfile.body.profileData, false)

    const adminLogin = await request(app)
        .post('/api/admin/login')
        .send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
    assert.deepEqual(adminLogin.body, { success: true })
    const adminToken = tokenFromLoginResponse(adminLogin, 'admin')
    const adminClaims = jwt.verify(adminToken, process.env.JWT_SECRET)
    assert.equal(adminClaims.role, authRoles.admin)

    const adminSession = await request(app)
        .get('/api/admin/session')
        .set('Cookie', `${authCookieNames.admin}=${adminToken}`)
    assert.equal(adminSession.status, 200)

    const patientInAdminCookie = await request(app)
        .get('/api/admin/session')
        .set('Cookie', createAuthCookie('user', 'patient-1').replace(
            authCookieNames.user,
            authCookieNames.admin
        ))
    assert.equal(patientInAdminCookie.status, 401)
})

test('patient logout clears the session cookie', async () => {
    const response = await request(app).post('/api/user/logout')

    assert.deepEqual(response.body, { success: true })
    const clearedCookie = response.headers['set-cookie']
        .find(cookie => cookie.startsWith(`${authCookieNames.user}=`))
    assert.match(clearedCookie, /Expires=Thu, 01 Jan 1970/i)
})

test('protected profile rejects missing, malformed, and role-mismatched cookies', async () => {
    const missing = await request(app).get('/api/user/get-profile')
    const malformed = await request(app)
        .get('/api/user/get-profile')
        .set('Cookie', `${authCookieNames.user}=invalid`)
    const wrongRole = await request(app)
        .get('/api/user/get-profile')
        .set('Cookie', createAuthCookie('doctor', 'doctor-1').replace(
            authCookieNames.doctor,
            authCookieNames.user
        ))

    assert.equal(missing.status, 401)
    assert.equal(malformed.status, 401)
    assert.equal(wrongRole.status, 401)
})
