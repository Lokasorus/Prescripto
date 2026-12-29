import axios from 'axios'
import { toast } from 'react-toastify'

const api = axios.create({
    baseURL: import.meta.env?.VITE_BACKEND_URL,
    withCredentials: true
})

api.interceptors.response.use(
    response => response,
    error => {
        if (error.response?.status === 429) {
            toast.error(
                error.response.data?.message || 'Too many requests. Please try again later.',
                { toastId: 'rate-limited' }
            )
        }

        if (error.response?.status === 401) {
            error.sessionExpired = true
            window.dispatchEvent(new Event('session-expired'))
        }

        return Promise.reject(error)
    }
)

export default api
