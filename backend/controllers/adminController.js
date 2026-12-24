// api for adding doctors
import {v2 as cloudinary} from 'cloudinary'
import { isCloudinaryConfigured } from '../config/cloudinary.js'
import doctorModel from '../models/doctorModel.js'
import validator from "validator"
import bcrypt from 'bcrypt'
import createToken from '../utils/createToken.js'
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie.js'
import appointmentModel from '../models/appointmentModel.js'
import userModel from '../models/userModel.js'
import { cancelActiveAppointment } from '../services/appointments.js'
import { invalidateDoctorDirectory } from '../services/doctorDirectory.js'
const addDoctor = async (req, res) => {
    try {
        const {name, email, password, speciality, degree, experience, about, fee, address} = req.body
        const imageFile = req.file // image uploaded through multer middleware

       // checking for all data to add doctor

       if(!name || !email || !password || !speciality || !degree || !experience || !about || !fee || !address){
        return res.json({
            success:false,
            message: "Missing Details"
        })
       }

       // we have all the data now we will validate the email format
       //using validator package
       if(!validator.isEmail(email)){
        return res.json({
            success:false,
            message: "Please Enter a valid Email"
        })
    }

        //validating strong password

        if(password.length < 8){
            return res.json({
            success:false,
            message: "Please Enter a strong password"
        })
    }

        if (!imageFile) {
            return res.status(400).json({
            success: false,
            message: "Doctor image is required"
        })
    }

        if (!isCloudinaryConfigured()) {
            return res.status(503).json({
            success: false,
            message: "Image uploads are not configured on this server"
        })
    }

     ////encryptin password
     const salt = await bcrypt.genSalt(10)
     const  hashedPassword = await bcrypt.hash(password, salt)

     //upload image to cloudinary
     const imageUpload = await cloudinary.uploader.upload(imageFile.path, {resource_type:"image"})
     const imageUrl = imageUpload.secure_url

     const doctorData = {
        name,
        email,
        image:imageUrl,
        password: hashedPassword,
        speciality,
        degree,
        experience,
        about,
        fee,
        address:JSON.parse(address), //we have address as an object but in formData we have to convert it into string
        date: Date.now()
     }

       const newDoctor = new doctorModel(doctorData)
       await newDoctor.save()
       await invalidateDoctorDirectory()

       res.json({success: true, message:"Doctor added"})
        
        

    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }
}

//API for the admin login
const loginAdmin = async (req,res) => {
    try {
        const {email, password} = req.body
        
        // Debug logs
        // console.log('Received email:', email)
        // console.log('Received password:', password)
        // console.log('Expected email:', process.env.ADMIN_EMAIL)
        // console.log('Expected password:', process.env.ADMIN_PASSWORD)
        
        if(email === process.env.ADMIN_EMAIL && password === process.env.ADMIN_PASSWORD){
            const token = createToken({ role: 'admin' })
            setAuthCookie(res, 'admin', token)
            clearAuthCookie(res, 'doctor')
            res.json({success:true})
        }else{
            res.json({success: false, message:"Invalid Credentials"})
        }
        
    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }
}

const logoutAdmin = (req, res) => {
    clearAuthCookie(res, 'admin')
    res.json({ success: true })
}

/// API to get all doctors list for admin panel

const allDoctors = async (req, res) => {
    try {

        const doctors = await doctorModel.find({}).select('-password') //remove the password property from the doctors response
        res.json({success:true, doctors})
        
    } catch (error) {
        console.log(error)
        res.json({success:false, message:error.message})
    }

}

///API to get all appointments list

const appointmentsAdmin = async (req, res) => {
    try {
        const appointments = await appointmentModel.find({})
        res.json({
            success:true,
            appointments
        })
    } catch (error) {

        console.log(error)
        res.json({success:false, message:error.message})
        
    }
}

//API for cancel appointment

const appointmentCancel = async (req, res) => {
    try {
        if (!await cancelActiveAppointment(req.body.appointmentId, {})) {
            return res.status(409).json({ success: false, message: 'Appointment cannot be cancelled' })
        }
        await invalidateDoctorDirectory()
        res.json({ success: true, message: 'Appointment cancelled' })
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

 // API to get the dashboard data for admin panel

 const adminDashboard = async (req, res) => {
    try {
        const [doctors, patients, appointments, latestAppointments] = await Promise.all([
            doctorModel.countDocuments({}).hint({ _id: 1 }),
            userModel.countDocuments({}).hint({ _id: 1 }),
            appointmentModel.countDocuments({}).hint({ _id: 1 }),
            appointmentModel.find({}).sort({ date: -1, _id: -1 }).limit(5).lean()
        ])

        const dashData = {
            doctors,
            appointments,
            patients,
            latestAppointments
        }

        res.json({
            success:true,
            dashData
        })


    } catch (error) {
        res.json({ success: false, message: error.message })
    }
 }

export {addDoctor, loginAdmin, logoutAdmin, allDoctors, appointmentsAdmin, appointmentCancel, adminDashboard}
