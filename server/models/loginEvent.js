// server/models/loginEvent.js
import mongoose from 'mongoose';

const loginEventSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: false },
  success: { type: Boolean, default: false },
  ts: { type: Number, default: () => Date.now() }, // epoch ms
  ip: { type: String, default: '' },
  deviceType: { type: String, default: '' },
  browser: { type: String, default: '' },
  note: { type: String, default: '' },
}, { timestamps: true });

// For convenience on counting windows, add an index on ts and userId
loginEventSchema.index({ userId: 1, ts: -1 });

const LoginEvent = mongoose.models.loginEvent || mongoose.model('loginEvent', loginEventSchema);

export default LoginEvent;
