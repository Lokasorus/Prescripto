import express from 'express'
import { getProfile, loginUser, logoutUser, registerUser, updateProfile, bookAppointment, listAppointment, cancelAppointment, paymentRazorpay, verifyRazorpay } from '../controllers/userController.js'
import authUser from '../middlewares/authUser.js'
import upload from '../middlewares/multer.js'
import { authLimiter, authenticatedApiLimiter, uploadLimiter } from '../middlewares/rateLimiters.js'

const userRouter = express.Router()
const authenticated = [authUser, authenticatedApiLimiter]

userRouter.post('/register', authLimiter, registerUser)
userRouter.post('/login', authLimiter, loginUser)
userRouter.post('/logout', logoutUser)
userRouter.get('/get-profile', ...authenticated, getProfile)
userRouter.post('/update-profile', ...authenticated, uploadLimiter, upload.single('image'), updateProfile)
userRouter.post('/book-appointment', ...authenticated, bookAppointment)
userRouter.get('/appointments', ...authenticated, listAppointment) //we will not send the userID directtly we will send the headers using the middleware

userRouter.post('/cancel-appointment', ...authenticated, cancelAppointment)
userRouter.post('/payment-razorpay', ...authenticated, paymentRazorpay)
userRouter.post('/verify-razorpay', ...authenticated, verifyRazorpay)


export default userRouter
