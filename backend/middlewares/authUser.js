import jwt from 'jsonwebtoken'
import { authCookieNames, authRoles } from '../utils/authCookie.js'

//user authentication middleware

const authUser = async (req, res, next) => {
    try {
        //if we have the token then only we can allow the user to make the api call otherwise we will terminate it

        const token = req.cookies?.[authCookieNames.user]
        if(!token){
            return res.status(401).json({
                success: false,
                message: 'Not authorized. Please log in again.'
            })
        }

        // to verify first we have to decode
        const token_decode = jwt.verify(token, process.env.JWT_SECRET)
        if (token_decode.role !== authRoles.user || !token_decode.id) {
            return res.status(401).json({
                success: false,
                message: 'Not authorized. Please log in again.'
            })
        }

        req.auth = { userId: token_decode.id }

        next() // transferred control to next function i.e all-doctors or add doctors

    } catch {
        return res.status(401).json({
            success: false,
            message: 'Not authorized. Please log in again.'
        })
    }

}

export default authUser