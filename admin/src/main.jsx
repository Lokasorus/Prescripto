import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'
import  AppContextProvider  from './context/AppContext'
import  AdminContextProvider  from './context/AdminContext'
import  DoctorContextProvider  from './context/DoctorContext'

localStorage.removeItem('aToken')
localStorage.removeItem('dToken')
axios.defaults.withCredentials = true
axios.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) {
      window.dispatchEvent(new Event('admin-session-expired'))
    }
    return Promise.reject(error)
  }
)

createRoot(document.getElementById('root')).render(
 <BrowserRouter>
  <AdminContextProvider>
    <DoctorContextProvider>
      <AppContextProvider>
        <App />
      </AppContextProvider>
    </DoctorContextProvider>
  </AdminContextProvider>
   
 </BrowserRouter>

)
