import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeSlot } from '../../services/appointments.js'

test('normalizes valid dates and 12-hour times to a stable UTC slot key', () => {
    assert.deepEqual(normalizeSlot('7_1_2027', '10:30 pm'), {
        date: '7_1_2027',
        time: '22:30',
        key: '2027-01-07T22:30'
    })
    assert.equal(normalizeSlot('7_1_2027', '12:00 am').time, '00:00')
    assert.equal(normalizeSlot('7_1_2027', '12:00 pm').time, '12:00')
    assert.equal(normalizeSlot('7_1_2027', '23:30').time, '23:30')
})

test('rejects invalid calendar dates, malformed times, and out-of-range values', () => {
    for (const [date, time] of [
        ['31_2_2027', '10:00 am'],
        ['29_2_2027', '10:00 am'],
        ['7_13_2027', '10:00 am'],
        ['7_1_2027', '0:30 am'],
        ['7_1_2027', '13:00 pm'],
        ['7_1_2027', '24:00'],
        ['7_1_2027', '10:60'],
        ['7_1_2027', 'morning']
    ]) {
        assert.equal(normalizeSlot(date, time), null, `${date} ${time} should be rejected`)
    }
})
