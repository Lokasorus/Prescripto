const sameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase()
const secure = process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production'

if (!['strict', 'lax', 'none'].includes(sameSite)) {
    throw new Error('COOKIE_SAME_SITE must be strict, lax, or none')
}

if (sameSite === 'none' && !secure) {
    throw new Error('COOKIE_SAME_SITE=none requires secure cookies')
}

const cookieOptions = {
    httpOnly: true,
    secure,
    sameSite,
    path: '/'
}

const authCookieNames = {
    user: 'user_session',
    admin: 'admin_session',
    doctor: 'doctor_session'
}

const setAuthCookie = (res, role, token) => {
    res.cookie(authCookieNames[role], token, cookieOptions)
}

const clearAuthCookie = (res, role) => {
    res.clearCookie(authCookieNames[role], cookieOptions)
}

export { authCookieNames, setAuthCookie, clearAuthCookie }
