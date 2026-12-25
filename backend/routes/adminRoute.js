import express from 'express'
import { addDoctor, adminDashboard, allDoctors, appointmentCancel, appointmentsAdmin, loginAdmin, logoutAdmin } from '../controllers/adminController.js'
import upload from '../middlewares/multer.js'
import authAdmin from '../middlewares/auth.admin.js'
import { changeAvailability } from '../controllers/doctorController.js'
import { authLimiter, authenticatedApiLimiter, uploadLimiter } from '../middlewares/rateLimiters.js'

const adminRouter = express.Router()
const authenticated = [authAdmin, authenticatedApiLimiter]

// Test route to verify router works
adminRouter.get('/test', (req, res) => {
    res.json({success: true, message: 'Admin router is working!'})
})

// Add doctor endpoint with file upload
adminRouter.post('/add-doctor', ...authenticated, uploadLimiter, upload.single('image'), addDoctor)
adminRouter.post('/login', authLimiter, loginAdmin)
adminRouter.post('/logout', logoutAdmin)
adminRouter.get('/session', ...authenticated, (req, res) => res.json({ success: true }))
adminRouter.post('/all-doctors', ...authenticated, allDoctors)
adminRouter.post('/change-availability', ...authenticated, changeAvailability)
adminRouter.get('/appointments', ...authenticated, appointmentsAdmin)
adminRouter.post('/cancel-appointment', ...authenticated, appointmentCancel)
adminRouter.get('/dashboard', ...authenticated, adminDashboard)



export default adminRouter
