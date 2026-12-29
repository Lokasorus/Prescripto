import jwt from 'jsonwebtoken'
import { authCookieNames } from '../utils/authCookie.js'

//doctor authentication middleware

const authDoctor = async (req, res, next) => {
    try {
        //if we have the token then only we can allow the user to make the api call otherwise we will terminate it

        const token = req.cookies?.[authCookieNames.doctor]
        if(!token){
            return res.status(401).json({
                success: false,
                message: 'Not authorized. Please log in again.'
            })
        }

        // to verify first we have to decode
        const token_decode = jwt.verify(token, process.env.JWT_SECRET)
        //decode token = emailid+password

        // Ensure req.body exists (for GET requests it might be undefined)
        if (!req.body) {
            req.body = {}
        }
        req.body.docId = token_decode.id

        next() // transferred control to next function i.e all-doctors or add doctors

    } catch {
        return res.status(401).json({
            success: false,
            message: 'Not authorized. Please log in again.'
        })
    }

}

export default authDoctor