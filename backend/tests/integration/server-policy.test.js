import '../helpers/environment.js'

import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createTestApp } from '../helpers/app.js'

const app = createTestApp()

test('test app root response works without starting database or deployment services', async () => {
    const response = await request(app).get('/')

    assert.equal(response.status, 200)
    assert.equal(response.text, 'API WORKING')
})

test('CORS permits configured origins and rejects unknown origins', async () => {
    const allowed = await request(app)
        .get('/')
        .set('Origin', 'https://patient.example.test')
    assert.equal(allowed.status, 200)
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://patient.example.test')
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true')

    const denied = await request(app)
        .get('/')
        .set('Origin', 'https://untrusted.example.test')
    assert.equal(denied.status, 403)
})

test('protected route rejects a request without its role cookie', async () => {
    const response = await request(app).get('/api/doctor/session')

    assert.equal(response.status, 401)
})
