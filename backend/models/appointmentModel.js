import mongoose from "mongoose";

const appointmentSchema = new mongoose.Schema({
    userId: {type: String, required: true},
    docId: {type: String, required: true},
    slotDate: {type:String, required:true},
    slotTime: {type:String, required:true},
    slotKey: {type:String},
    userData: {type: Object, required:true},
    docData :{type: Object, required:true},
    amount: {type: Number, required:true},
    date: {type: Number, required:true},
    cancelled : {type: Boolean, default: false},
    payment: {type:Boolean, default: false},
    isCompleted:{type: Boolean, default:false}
}, { autoIndex: false })

appointmentSchema.index({ date: -1, _id: -1 })
appointmentSchema.index({ docId: 1, date: -1, _id: -1 })
appointmentSchema.index({ docId: 1, slotKey: 1 }, {
    name: 'one_active_appointment_per_slot',
    unique: true,
    partialFilterExpression: { cancelled: false, slotKey: { $type: 'string' } }
})
appointmentSchema.index({ cancelled: 1, slotKey: 1 })

const appointmentModel = mongoose.models.appointment || mongoose.model('appointment', appointmentSchema)

export default appointmentModel

