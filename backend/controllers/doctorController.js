import doctorModel from '../models/doctorModel.js'
import bcrypt from 'bcrypt'
import createToken from '../utils/createToken.js'
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie.js'
import appointmentModel from '../models/appointmentModel.js'
import { cancelActiveAppointment } from '../services/appointments.js'
import { invalidateDoctorDirectory, listPublicDoctors } from '../services/doctorDirectory.js'

const changeAvailability = async (req, res) => {
    try {

        const {docId} = req.body

        const docData = await doctorModel.findById(docId)
        await doctorModel.findByIdAndUpdate(docId, {available: !docData.available})
        await invalidateDoctorDirectory()
        res.json({
            success:true, message: 'Availability changed'
        })
        
    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }
}

const doctorList = async (req, res) => {
    try {
        const { doctors, cache } = await listPublicDoctors()
        res.set('X-Directory-Cache', cache)
        res.json({ success: true, doctors })
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

//API for doctor login 

const loginDoctor = async (req, res) => {
    try {

        const {email, password} = req.body
        const doctor = await doctorModel.findOne({email})

        if(!doctor){
            return res.json({
                success: false,
                message: "invalid credentials"
            })
        }

        const isMatch = await bcrypt.compare(password, doctor.password)

        if(isMatch){
            const token = createToken({id: doctor._id})

            setAuthCookie(res, 'doctor', token)
            clearAuthCookie(res, 'admin')
            res.json({ success: true })
        }else{
            return res.json({
                success:false,
                message:"Invalid Credentials"
            })
        }

        
    } catch (error) {

        console.log(error)
        res.json({success:false, message:error.message})

        
    }
}

const logoutDoctor = (req, res) => {
    clearAuthCookie(res, 'doctor')
    res.json({ success: true })
}

// API to get the doctor appointments for doctor panel

const appointmentsDoctor = async (req, res) => {

    try {

        const {docId} = req.body
        const appointments = await appointmentModel.find({ docId })

        res.json({
            success: true,
            appointments
        })



        
    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }
}

///API to mark the appointment completed for doctor panel
const appointmentComplete = async (req, res) => {
    try {
        const { docId, appointmentId } = req.body
        const updated = await appointmentModel.findOneAndUpdate(
            { _id: appointmentId, docId, cancelled: false },
            { $set: { isCompleted: true } }
        )
        if (!updated) return res.status(409).json({ success: false, message: 'Appointment cannot be completed' })
        res.json({ success: true, message: 'Appointment completed' })
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

const appointmentCancel = async (req, res) => {
    try {
        const { docId, appointmentId } = req.body
        if (!await cancelActiveAppointment(appointmentId, { docId })) {
            return res.status(409).json({ success: false, message: 'Appointment cannot be cancelled' })
        }
        await invalidateDoctorDirectory()
        res.json({ success: true, message: 'Appointment cancelled' })
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

//API to create the dashboard data for the doctor panel

const doctorDashboard = async (req, res) => {
    try {

        const {docId} = req.body
        const [[summary], latestAppointments] = await Promise.all([
            appointmentModel.aggregate([
                { $match: { docId } },
                { $group: {
                    _id: null,
                    earnings: { $sum: { $cond: [{ $or: ['$isCompleted', '$payment'] }, '$amount', 0] } },
                    appointments: { $sum: 1 },
                    patientIds: { $addToSet: '$userId' }
                } },
                { $project: { _id: 0, earnings: 1, appointments: 1, patients: { $size: '$patientIds' } } }
            ]),
            appointmentModel.find({ docId }).sort({ date: -1, _id: -1 }).limit(5).lean()
        ])

        const dashData = {
            ...(summary ?? { earnings: 0, appointments: 0, patients: 0 }),
            latestAppointments
        }

        res.json({
            success:true,
            dashData
        })
        

        
    } catch (error) {

        console.log(error)
        res.json({success:false, message:error.message})
        
    }
}

///API to get the doctor profile for the doctor panel

const doctorProfile = async (req, res) => {
    try {

        const {docId} = req.body
        const profileData = await doctorModel.findById(docId).select('-password')
        
        res.json({
            success:true,
            profileData
        })
        
    } catch (error) {

        console.log(error)
        res.json({success:false, message:error.message})
        
    }
}

///APi to update the doctor profile data from the doctor panel

const updateDoctorProfile = async (req,res) =>{
    try {
        const {docId, fee, address, available} = req.body

        await doctorModel.findByIdAndUpdate(docId, {fee, address, available})
        await invalidateDoctorDirectory()

        res.json({
            success:true,
            message:"Profile updated"
        })
    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }
}
export {changeAvailability, doctorList, loginDoctor, logoutDoctor, appointmentsDoctor, appointmentCancel, appointmentComplete, doctorDashboard, doctorProfile, updateDoctorProfile}
