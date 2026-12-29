import jwt from 'jsonwebtoken'
import { authCookieNames, authRoles } from '../../utils/authCookie.js'

export function createToken(role, id) {
    const claims = { role: authRoles[role] }
    if (id) claims.id = String(id)
    return jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: '1h' })
}

export function createAuthCookie(role, id) {
    return `${authCookieNames[role]}=${createToken(role, id)}`
}

export function tokenFromLoginResponse(response, role) {
    const cookie = response.headers['set-cookie']
        ?.find(value => value.startsWith(`${authCookieNames[role]}=`))
    assertCookieExists(cookie, role)
    return cookie.slice(authCookieNames[role].length + 1).split(';', 1)[0]
}

function assertCookieExists(cookie, role) {
    if (!cookie) throw new Error(`Expected ${role} authentication cookie`)
}
