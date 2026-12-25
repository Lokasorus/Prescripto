import { createContext, useCallback, useState } from "react";
import api from '../api/api.js'
import { useEffect } from "react";
import { toast } from "react-toastify";



// eslint-disable-next-line react-refresh/only-export-components
export const AppContext = createContext()

const AppContextProvider = (props) => {

    const currencySymbol = '₹'

    const[doctors, setDoctors] = useState([]) //for storing doctors list data getting from getDoctors api
    const [token, setToken] = useState(false)

    //state variable to store the userData
    const [userData, setUserData] = useState(false)

    const getDoctorsData = async () => {
        try {
            const {data} = await api.get('/api/doctor/list')
            
            if(data.success){
                setDoctors(data.doctors)
            }else{
                toast.error(data.message)
            }
        } catch (error) {
            console.log(error)
            if (!error.sessionExpired && error.response?.status !== 429) toast.error(error.message)
        }
    }

    const loadUserProfileData = useCallback(async () => {
        try {

            const {data} = await api.get('/api/user/get-profile')
            if(data.success){
                setUserData(data.userData)
                setToken(true)
            }else{
                toast.error(data.message)
            }
            
        } catch (error) {
            console.log(error)
            if (!error.sessionExpired && error.response?.status !== 429) toast.error(error.message)
        }

    }, [])

    const value = {
        //whatever we add here can be accessed in any component
        doctors, currencySymbol, getDoctorsData, token, setToken, userData, setUserData, loadUserProfileData
    }

    useEffect(()=>{
        getDoctorsData()
    },[])

    useEffect(() => {
        const handleSessionExpired = () => {
            if (token) {
                toast.error('Session expired. Please log in again.', { toastId: 'session-expired' })
            }
            setToken('')
            setUserData(false)
        }

        window.addEventListener('session-expired', handleSessionExpired)
        return () => window.removeEventListener('session-expired', handleSessionExpired)
    }, [token])

    useEffect(() => {
        loadUserProfileData()
    }, [loadUserProfileData])


    return (
        <AppContext.Provider value ={value}>
            {props.children}
        </AppContext.Provider>
    )
}

export default AppContextProvider