import express from 'express'
import { appointmentCancel, appointmentComplete, appointmentsDoctor, doctorDashboard, doctorList, doctorProfile, loginDoctor, logoutDoctor, updateDoctorProfile } from '../controllers/doctorController.js'
import authDoctor from '../middlewares/authDoctor.js'
import { authLimiter, authenticatedApiLimiter } from '../middlewares/rateLimiters.js'

const doctorRouter = express.Router()
const authenticated = [authDoctor, authenticatedApiLimiter]

doctorRouter.get('/list', doctorList)
doctorRouter.post('/login', authLimiter, loginDoctor)
doctorRouter.post('/logout', logoutDoctor)
doctorRouter.get('/session', ...authenticated, (req, res) => res.json({ success: true }))
doctorRouter.get('/appointments', ...authenticated, appointmentsDoctor)
doctorRouter.post('/complete-appointment', ...authenticated, appointmentComplete)
doctorRouter.post('/cancel-appointment', ...authenticated, appointmentCancel)
doctorRouter.get('/dashboard', ...authenticated, doctorDashboard)
doctorRouter.get('/profile', ...authenticated, doctorProfile)
doctorRouter.post('/update-profile', ...authenticated, updateDoctorProfile)



export default doctorRouter
