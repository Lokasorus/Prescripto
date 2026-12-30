import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import { toast } from 'react-toastify'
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
    if (error.response?.status === 429) {
      toast.error(
        error.response.data?.message || 'Too many requests. Please try again later.',
        { toastId: 'rate-limited' }
      )
    }

    if (error.response?.status === 401) {
      const path = (error.config?.url || '').split('?')[0]
      const match = path.match(/\/api\/(admin|doctor)\/([^/]+)\/?$/)
      if (match && match[2] !== 'session' && match[2] !== 'login') {
        window.dispatchEvent(new Event(`${match[1]}-session-expired`))
      }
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
