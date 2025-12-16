// server/models/userModel.js
import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },

  // existing OTP / verification fields
  verifyOtp: { type: String, default: '' },
  verifyOtpExpires: { type: Number, default: 0 },
  isAccountVerified: { type: Boolean, default: false },
  resetOtp: { type: String, default: '' },
  resetOtpExpires: { type: Number, default: 0 },

  // new MFA fields used for step-up OTP
  mfaOtp: { type: String, default: '' },            // hashed OTP
  mfaOtpExpires: { type: Number, default: 0 },      // epoch ms expiry

}, { timestamps: true });

const UserModel = mongoose.models.user || mongoose.model("user", userSchema);

export default UserModel;
