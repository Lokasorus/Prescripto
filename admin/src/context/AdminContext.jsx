import axios from "axios";

import { createContext, useEffect, useState } from "react";
import { toast } from "react-toastify";


const AdminContext = createContext()

const AdminContextProvider = (props) => {

    const [aToken, setAToken] = useState(false)
    const backendUrl = import.meta.env.VITE_BACKEND_URL

     const[doctors, setDoctors] = useState([]) //for storing doctors list data getting from getAllDoctors api

     //creating state variable to store the appointments data

     const [appointments, setAppointments] = useState([])

     const [dashData, setDashData] = useState(false) // to store the dashboard data like total doctors, total appointments, total users

    const getAllDoctors = async () => {
        try {
            const {data} = await axios.post(backendUrl + '/api/admin/all-doctors', {})

            if(data.success){
                setDoctors(data.doctors)
                //console.log(data.doctors) // when clicked on DOctors List we will get the doctors data in the console
            }else{
                toast.error(data.message)
            }
            
        } catch (error) {
            if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
        }
    }

    const changeAvailability = async (docId) => {
        try {
            
            const {data} = await axios.post(backendUrl + '/api/admin/change-availability', {docId})

            if(data.success){
                toast.success(data.message)
                getAllDoctors() // to refresh the doctors list after changing availability
            }
        } catch (error) {
            if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
        }
    }

    const getAllAppointments = async () => {

        try {

            const {data} = await axios.get(backendUrl + '/api/admin/appointments')
            if(data.success){
                setAppointments(data.appointments)
                console.log(data.appointments)
            }else{
                toast.error(data.message)
            }
            
        } catch (error) {
            if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
        }
    }

    const getDashData = async () => {
        try {

            const{data} = await axios.get(backendUrl + '/api/admin/dashboard')

            if(data.success){
                setDashData(data.dashData)
                console.log(data.dashData)

            }else{
                toast.error(data.message)
            }
            
        } catch (error) {
            if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
            
        }
    }

    const cancelAppointment = async (appointmentId) => {
        try {

            const {data} = await axios.post(backendUrl + '/api/admin/cancel-appointment', {appointmentId})
            if(data.success){
                toast.success(data.message)
                getAllAppointments() // to refresh the appointments list after cancelling an appointment
            }else{
                toast.error(data.message)
            }

            
        } catch (error) {
            if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
        }
    }


    const value = {
        aToken, setAToken, backendUrl, doctors, getAllDoctors, changeAvailability, appointments, setAppointments, getAllAppointments, cancelAppointment, dashData, getDashData

    }

    useEffect(() => {
        if (!backendUrl) return

        axios.get(backendUrl + '/api/admin/session')
            .then(({data}) => {
                if (data.success) setAToken(true)
            })
            .catch(error => {
                if (error.response?.status !== 401 && error.response?.status !== 429) toast.error(error.message)
            })
    }, [backendUrl])

    useEffect(() => {
        const handleSessionExpired = () => {
            if (aToken) {
                setAToken(false)
                toast.error('Session expired. Please log in again.', { toastId: 'session-expired' })
            }
        }

        window.addEventListener('admin-session-expired', handleSessionExpired)
        return () => window.removeEventListener('admin-session-expired', handleSessionExpired)
    }, [aToken])

   
    return (
        <AdminContext.Provider value ={value}>
            {props.children}
        </AdminContext.Provider>  
    )
}

export { AdminContext };
export default AdminContextProvider;