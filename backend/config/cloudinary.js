
import { v2 as cloudinary } from 'cloudinary'

let cloudinaryConfigured = false

const connectCloudinary = async () => {
    const cloudName = process.env.CLOUDINARY_NAME?.trim()
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
    const apiSecret = process.env.CLOUDINARY_SECRET_KEY?.trim()

    const credentials = [cloudName, apiKey, apiSecret]

    // All credentials missing: allow local development
    if (credentials.every(value => !value)) {
        console.warn(
            'Cloudinary not configured. Image uploads are unavailable.'
        )
        return false
    }

    // Some credentials missing: fail immediately
    if (credentials.some(value => !value)) {
        throw new Error('Incomplete Cloudinary configuration')
    }

    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret
    })

    cloudinaryConfigured = true

    console.log('Cloudinary configured successfully')

    return true
}

const isCloudinaryConfigured = () => cloudinaryConfigured

export { isCloudinaryConfigured }

export default connectCloudinary
