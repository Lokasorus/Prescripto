import '../helpers/environment.js'

import assert from 'node:assert/strict'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import {
    authCookieNames,
    authRoles,
    clearAuthCookie,
    setAuthCookie
} from '../../utils/authCookie.js'
import createToken from '../../utils/createToken.js'
import authUser from '../../middlewares/authUser.js'
import authDoctor from '../../middlewares/authDoctor.js'
import authAdmin from '../../middlewares/auth.admin.js'
import { createToken as createTestToken } from '../helpers/auth.js'

test('createToken signs claims using the configured secret and expiry', () => {
    const signed = createToken({ id: 'patient-1', role: authRoles.user })
    const decoded = jwt.verify(signed, process.env.JWT_SECRET)

    assert.equal(decoded.id, 'patient-1')
    assert.equal(decoded.role, authRoles.user)
    assert.ok(decoded.exp > decoded.iat)
})

test('auth cookies are HttpOnly and clear using the same cookie name', () => {
    const cookies = []
    const response = {
        cookie(name, value, options) {
            cookies.push({ name, value, options })
        },
        clearCookie(name, options) {
            cookies.push({ name, options, cleared: true })
        }
    }

    setAuthCookie(response, 'user', 'signed-token')
    clearAuthCookie(response, 'user')

    assert.equal(cookies[0].name, authCookieNames.user)
    assert.equal(cookies[0].value, 'signed-token')
    assert.equal(cookies[0].options.httpOnly, true)
    assert.equal(cookies[0].options.sameSite, 'lax')
    assert.deepEqual(cookies[1], {
        name: authCookieNames.user,
        options: cookies[0].options,
        cleared: true
    })
})

function runMiddleware(middleware, cookieName, signedToken) {
    let nextCalled = false
    const response = {
        statusCode: 200,
        body: undefined,
        status(statusCode) {
            this.statusCode = statusCode
            return this
        },
        json(body) {
            this.body = body
            return this
        }
    }
    const req = { cookies: signedToken ? { [cookieName]: signedToken } : {} }

    return Promise.resolve(middleware(req, response, () => {
        nextCalled = true
    })).then(() => ({ req, response, nextCalled }))
}

test('role middleware accepts the matching token and derives req.auth identity', async () => {
    const cases = [
        {
            middleware: authUser,
            role: 'user',
            id: 'patient-1',
            expected: { userId: 'patient-1' }
        },
        {
            middleware: authDoctor,
            role: 'doctor',
            id: 'doctor-1',
            expected: { docId: 'doctor-1' }
        },
        {
            middleware: authAdmin,
            role: 'admin',
            expected: { role: 'admin' }
        }
    ]

    for (const roleCase of cases) {
        const { req, response, nextCalled } = await runMiddleware(
            roleCase.middleware,
            authCookieNames[roleCase.role],
            createTestToken(roleCase.role, roleCase.id)
        )
        assert.equal(response.statusCode, 200)
        assert.deepEqual(req.auth, roleCase.expected)
        assert.equal(nextCalled, true)
    }
})

test('role middleware rejects missing, malformed, expired, wrong-role, and role-less tokens', async () => {
    const cases = [
        { middleware: authUser, role: 'user', id: 'patient-1', wrongRole: 'doctor' },
        { middleware: authDoctor, role: 'doctor', id: 'doctor-1', wrongRole: 'user' },
        { middleware: authAdmin, role: 'admin', wrongRole: 'doctor' }
    ]

    for (const roleCase of cases) {
        const cookieName = authCookieNames[roleCase.role]
        const badSignature = jwt.sign(
            { role: authRoles[roleCase.role], id: roleCase.id },
            'not-the-test-secret'
        )
        const scenarios = [
            undefined,
            'not-a-jwt',
            jwt.sign({ role: authRoles[roleCase.role], id: roleCase.id }, process.env.JWT_SECRET, { expiresIn: -1 }),
            createTestToken(roleCase.wrongRole, 'other-id'),
            jwt.sign({ id: roleCase.id }, process.env.JWT_SECRET),
            badSignature
        ]

        for (const signedToken of scenarios) {
            const { response, nextCalled } = await runMiddleware(
                roleCase.middleware,
                cookieName,
                signedToken
            )
            assert.equal(response.statusCode, 401)
            assert.equal(nextCalled, false)
        }
    }
})

test('patient and doctor middleware require an identity claim', async () => {
    const cases = [
        { middleware: authUser, role: 'user' },
        { middleware: authDoctor, role: 'doctor' }
    ]

    for (const roleCase of cases) {
        const noId = jwt.sign({ role: authRoles[roleCase.role] }, process.env.JWT_SECRET)
        const { response, nextCalled } = await runMiddleware(
            roleCase.middleware,
            authCookieNames[roleCase.role],
            noId
        )
        assert.equal(response.statusCode, 401)
        assert.equal(nextCalled, false)
    }
})
