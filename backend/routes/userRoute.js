import express from 'express'
import { getProfile, loginUser, logoutUser, registerUser, updateProfile, bookAppointment, listAppointment, cancelAppointment, paymentRazorpay, verifyRazorpay } from '../controllers/userController.js'
import authUser from '../middlewares/authUser.js'
import upload from '../middlewares/multer.js'
import { limitAuth, limitBookings } from '../middlewares/rateLimit.js'

const userRouter = express.Router()

userRouter.post('/register', limitAuth, registerUser)
userRouter.post('/login', limitAuth, loginUser)
userRouter.post('/logout', logoutUser)
userRouter.get('/get-profile', authUser, getProfile)
userRouter.post('/update-profile', upload.single('image'), authUser, updateProfile)
userRouter.post('/book-appointment', authUser, limitBookings, bookAppointment)
userRouter.get('/appointments', authUser, listAppointment) //we will not send the userID directtly we will send the headers using the middleware

userRouter.post('/cancel-appointment', authUser, cancelAppointment)
userRouter.post('/payment-razorpay',authUser, paymentRazorpay)
userRouter.post('/verify-razorpay', authUser, verifyRazorpay)


export default userRouter
