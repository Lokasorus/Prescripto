import Razorpay from "razorpay";
import { isCloudinaryConfigured } from "../config/cloudinary.js";

import validator from "validator";
import { v2 as cloudinary } from "cloudinary";

import bcrypt from "bcrypt";
import createToken from "../utils/createToken.js";
import { clearAuthCookie, setAuthCookie } from "../utils/authCookie.js";
import userModel from "../models/userModel.js";
import doctorModel from "../models/doctorModel.js";
import appointmentModel from "../models/appointmentModel.js";
import {
  cancelActiveAppointment,
  findOwnedAppointment,
  markAppointmentPaidForOwner,
  normalizeSlot
} from '../services/appointments.js'

//API to register user

const registerUser = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !password || !email) {
      return res.json({ success: false, message: "Missing Details" });
    }
    if (!validator.isEmail(email)) {
      return res.json({ success: false, message: "Enter a valid Email" });
    }
    if (password.length < 8) {
      return res.json({ success: false, message: "Enter a Strong Password" });
    }

    //Adding the user in the database
    //first encrypting the password

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    //saving the hashed password in the database
    const userData = {
      name,
      email,
      password: hashedPassword,
    };

    const newUser = new userModel(userData);

    const user = await newUser.save();
    //_id propeerty in user object by using this we will get a token

    const token = createToken({ id: user._id, role: 'user' });

    setAuthCookie(res, 'user', token)
    res.json({ success: true });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

//api for login user
const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await userModel.findOne({ email });
    if (!user) {
      return res.json({ success: false, message: "User Doesn't exist" });
    }
    const isMatch = await bcrypt.compare(password, user.password);

    if (isMatch) {
      const token = createToken({ id: user._id, role: 'user' });
      setAuthCookie(res, 'user', token)
      return res.json({ success: true });
    } else {
      return res.json({ success: false, message: "Invalid Credentials" });
    }
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

const logoutUser = (req, res) => {
  clearAuthCookie(res, 'user')
  res.json({ success: true })
}

//Get profile data api
const getProfile = async (req, res) => {
  try {
    //getting the userid using the authentication
    //user will send the token and by using that we will get the user id
    //now to change the header into the user id we will create a middleware authUser
    const { userId } = req.auth;
    const userData = await userModel.findById(userId).select("-password");

    res.json({ success: true, userData });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

///api to update user profile
const updateProfile = async (req, res) => {
  try {
    const { userId } = req.auth;
    const { name, phone, address, dob, gender } = req.body;
    const imageFile = req.file;

    if (!name || !phone || !address || !dob || !gender) {
      return res.json({ success: false, message: "Data Missing" });
    }

    if (imageFile && !isCloudinaryConfigured()) {
    return res.status(503).json({
        success: false,
        message: "Image uploads are not configured on this server"
    });
}

    await userModel.findByIdAndUpdate(userId, {
      name,
      phone,
      address: JSON.parse(address),
      dob,
      gender,
    });
    if (imageFile) {
      // upload image to cloudinary
      const imageUpload = await cloudinary.uploader.upload(imageFile.path, {
        resource_type: "image",
      });
      const imageURL = imageUpload.secure_url;

      await userModel.findByIdAndUpdate(userId, { image: imageURL });
    }

    res.json({ success: true, message: "Profile Updated" });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};

///api to book the apppointment

const bookAppointment = async (req, res) => {
    try {
        const { userId } = req.auth
        const { docId, slotDate, slotTime } = req.body
        const slot = normalizeSlot(slotDate, slotTime)
        if (!slot || !/:(00|30)$/.test(slot.time)) {
            return res.status(400).json({ success: false, message: 'Choose a valid half-hour appointment slot' })
        }

        const [docData, userData] = await Promise.all([
            doctorModel.findById(docId).select('-password -slots_booked').lean(),
            userModel.findById(userId).select('-password').lean()
        ])
        if (!docData?.available) return res.status(409).json({ success: false, message: 'Doctor not available' })
        if (!userData) return res.status(404).json({ success: false, message: 'Patient not found' })

        await appointmentModel.create({
            userId, docId: String(docData._id), userData, docData,
            amount: docData.fee, slotTime: slot.time, slotDate: slot.date, slotKey: slot.key, date: Date.now()
        })
        res.json({ success: true, message: 'Appointment booked' })
    } catch (error) {
        if (error.code === 11000 && error.keyPattern?.slotKey) {
            return res.status(409).json({ success: false, message: 'Slot is already booked' })
        }
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}

//API to get user appointments for frontend my-appoitnments page

const listAppointment = async (req, res) => {
  try {
    const { userId } = req.auth;
    const appointments = await appointmentModel.find({ userId }); // finding the appointment with the userId

    res.json({
      success: true,
      appointments,
    });
  } catch (error) {
    console.log(error);
    res.json({ success: false, message: error.message });
  }
};
//API to cancel the appointment

const cancelAppointment = async (req, res) => {
    try {
        const { userId } = req.auth
        const { appointmentId } = req.body
        if (!await cancelActiveAppointment(appointmentId, { userId })) {
            return res.status(409).json({ success: false, message: 'Appointment cannot be cancelled' })
        }
        res.json({ success: true, message: 'Appointment cancelled' })
    } catch (error) {
        console.log(error)
        res.json({ success: false, message: error.message })
    }
}


// Lazily initialize Razorpay when payment functionality is requested

let razorpayInstance = null

const getRazorpayInstance = () => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim()
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim()

    if (!keyId || !keySecret) {
        return null
    }

    if (!razorpayInstance) {
        razorpayInstance = new Razorpay({
            key_id: keyId,
            key_secret: keySecret
        })
    }

    return razorpayInstance
}

// Create Razorpay payment order

const paymentRazorpay = async (req, res) => {
    try {
        const { userId } = req.auth
        const { appointmentId } = req.body
        const appointmentData = await findOwnedAppointment(appointmentId, { userId })

        if (!appointmentData || appointmentData.cancelled) {
            return res.json({
                success: false,
                message: "Appointment cancelled or not found"
            })
        }

        const razorpayClient = getRazorpayInstance()

        if (!razorpayClient) {
            return res.status(503).json({
                success: false,
                message: "Online payments are not configured on this server"
            })
        }

        const options = {
            amount: appointmentData.amount * 100,
            currency: process.env.CURRENCY || "INR",
            receipt: appointmentId
        }

        const order = await razorpayClient.orders.create(options)

        res.json({
            success: true,
            order
        })

    } catch (error) {
        console.log(error)

        res.status(500).json({
            success: false,
            message: error.message
        })
    }
}

// Verify Razorpay payment

const verifyRazorpay = async (req, res) => {
    try {
        const razorpayClient = getRazorpayInstance()

        if (!razorpayClient) {
            return res.status(503).json({
                success: false,
                message: "Online payments are not configured on this server"
            })
        }

        const { razorpay_order_id } = req.body

        if (!razorpay_order_id) {
            return res.json({
                success: false,
                message: "Order ID is required"
            })
        }

        const orderInfo = await razorpayClient.orders.fetch(
            razorpay_order_id
        )

        if (orderInfo.status === 'paid') {
            const appointment = await markAppointmentPaidForOwner(
                orderInfo.receipt,
                req.auth.userId
            )
            if (!appointment) {
                return res.status(404).json({
                    success: false,
                    message: "Appointment cancelled or not found"
                })
            }

            return res.json({
                success: true,
                message: "Payment Successful"
            })
        }

        return res.json({
            success: false,
            message: "Payment Failed"
        })

    } catch (error) {
        console.log(error)

        res.status(500).json({
            success: false,
            message: error.message
        })
    }
}


export {
  registerUser,
  loginUser,
  logoutUser,
  getProfile,
  updateProfile,
  bookAppointment,
  listAppointment,
  cancelAppointment,
  paymentRazorpay,
  verifyRazorpay
};
