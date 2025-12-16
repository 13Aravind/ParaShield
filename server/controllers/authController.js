// server/controllers/authController.js
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import UserModel from '../models/userModel.js';
import transporter from '../config/nodemailer.js';
import * as mlProxy from '../services/mlProxy.js';
import LoginEvent from '../models/loginEvent.js';
import { buildMlPayloadFromReq } from '../services/payloadBuilder.js';

// ========================
// Common Cookie Options
// ========================
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
};

// ========================
// Helper: Generate Secure OTP
// ========================
const generateOtp = () => String(crypto.randomInt(100000, 999999)).padStart(6, '0');

// ========================
// Helper: Hash OTP (Optional)
// ========================
const hashOtp = (otp) =>
  crypto.createHash('sha256').update(otp).digest('hex');

// ========================
// Register Controller
// ========================
export const register = async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ success: false, message: "All fields are required" });
  }

  try {
    const existingUser = await UserModel.findOne({ email });

    if (existingUser) {
      return res.status(400).json({ success: false, message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new UserModel({ name, email, password: hashedPassword });
    await user.save();

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

    res.cookie('token', token, cookieOptions);

    const mailOptions = {
      from: process.env.SENDER_EMAIL,
      to: email,
      subject: "Welcome to Our Service",
      text: `Hello ${name},\n\nThank you for registering! Your account has been created with email ID: ${email}.\n\nBest regards,\nDP NETHA.`
    };

    try {
      await transporter.sendMail(mailOptions);
    } catch (mailErr) {
      console.error("Mail Error (Register):", mailErr.message);
    }

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      token
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Login Controller (with ML decisioning via mlProxy)
// ========================
export const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "All fields are required" });
  }

  try {
    const user = await UserModel.findOne({ email });

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid email or password" });
    }

    // verify credentials first
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      // optional: log failed attempt asynchronously
      mlProxy.logAccessAsync({
        userId: user._id ? user._id.toString() : 'unknown',
        decision: 'AUTH_FAILED_BAD_CREDENTIALS',
        mlScore: null,
        payload: { email, reason: 'bad_credentials' }
      });
      return res.status(400).json({ success: false, message: "Invalid email or password" });
    }

    // Build ML payload using helper (safe, uses DB helpers if available)
    try {
      const mlPayload = await buildMlPayloadFromReq(req, user, {
        countLoginEvents: async (userId) => {
          try {
            return await LoginEvent.countDocuments({ userId, ts: { $gte: Date.now() - 30 * 24 * 60 * 60 * 1000 } });
          } catch (e) {
            return 0;
          }
        },
        countFailedAttempts: async (userId) => {
          try {
            return await LoginEvent.countDocuments({ userId, success: false, ts: { $gte: Date.now() - 6 * 60 * 60 * 1000 } });
          } catch (e) {
            return 0;
          }
        }
      });

      // Fire-and-forget: save a login event record (do not await)
      LoginEvent.create({
        userId: user._id,
        success: true,
        ip: (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString(),
        deviceType: mlPayload.device_type,
        browser: mlPayload.browser,
        note: 'login attempt (recorded before ML decision)'
      }).catch((e) => console.warn('LoginEvent create failed', e?.message || e));

      // Call ML via proxy (safe)
      const mlResp = await mlProxy.scoreLogin(mlPayload, { timeout: 3000, retries: 2 });

      if (!mlResp.ok) {
        // fallback — ML unavailable: require STEP_UP (MFA)
        mlProxy.logAccessAsync({
          userId: user._id ? user._id.toString() : 'unknown',
          decision: 'ML_UNAVAILABLE_STEPUP',
          mlScore: null,
          payload: mlPayload
        });

        // Generate and send MFA OTP as fallback when ML is unavailable
        try {
          const otp = generateOtp();
          const hashed = hashOtp(otp);
          user.mfaOtp = hashed;
          user.mfaOtpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
          await user.save();

          const mailOptions = {
            from: process.env.SENDER_EMAIL,
            to: user.email,
            subject: "Your MFA OTP",
            text: `Your login OTP is ${otp}. It is valid for 10 minutes. If you did not request this, please ignore.`
          };
          try { await transporter.sendMail(mailOptions); } catch (mailErr) { console.error("Mail Error (MFA OTP send):", mailErr.message); }
        } catch (mfaErr) {
          console.warn("MFA fallback generation failed", mfaErr?.message || mfaErr);
        }

        return res.status(202).json({
          success: true,
          decision: 'STEP_UP',
          reason: 'ML service unavailable - require step-up (MFA)',
          email: user.email
        });
      }

      const decision = (mlResp.data.decision || '').toUpperCase();
      const riskScore = mlResp.data.risk_score ?? mlResp.data.probability ?? null;

      // async on-chain / audit log
      mlProxy.logAccessAsync({
        userId: user._id ? user._id.toString() : 'unknown',
        decision,
        mlScore: riskScore,
        payload: mlPayload
      });

      // Branch on ML decision
      if (decision === 'ALLOW') {
        // create token + cookie and return success
        const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
        res.cookie('token', token, cookieOptions);

        return res.status(200).json({
          success: true,
          message: "Login successful",
          token,
          decision,
          riskScore
        });
      }

      if (decision === 'STEP_UP' || decision === 'STEP-UP' || decision === 'STEP_UP_AUTH') {
        // generate one-time MFA OTP, save hashed value into user document (short expiry),
        // then email it and require the frontend to call verify endpoint.
        try {
          const otp = generateOtp();
          const hashed = hashOtp(otp);
          user.mfaOtp = hashed;
          user.mfaOtpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
          await user.save();

          const mailOptions = {
            from: process.env.SENDER_EMAIL,
            to: user.email,
            subject: "Your MFA OTP",
            text: `Your login OTP is ${otp}. It is valid for 10 minutes. If you did not request this, please ignore.`
          };
          try { await transporter.sendMail(mailOptions); } catch (mailErr) { console.error("Mail Error (MFA OTP send):", mailErr.message); }

          return res.status(202).json({
            success: true,
            status: 'challenge',
            decision,
            riskScore,
            next_step: 'MFA',
            message: 'Step-up required — MFA OTP sent to email',
            email: user.email
          });
        } catch (e) {
          console.warn("MFA generation error", e?.message || e);
          return res.status(202).json({
            success: true,
            decision: 'STEP_UP',
            reason: 'mfa_generation_failed'
          });
        }
      }

      if (decision === 'BLOCK') {
        return res.status(403).json({
          success: false,
          decision,
          riskScore,
          message: 'Login blocked by policy'
        });
      }

      // Unknown decision fallback -> require step-up
      return res.status(202).json({
        success: true,
        decision: decision || 'UNKNOWN',
        riskScore,
        message: 'Unknown ML decision - fallback to STEP_UP'
      });

    } catch (mlErr) {
      // If ML integration code threw unexpectedly, fallback safely
      console.warn('ML integration error (fallback to STEP_UP):', mlErr?.message || mlErr);

      // Attempt to generate MFA OTP as a fallback
      try {
        const otp = generateOtp();
        const hashed = hashOtp(otp);
        user.mfaOtp = hashed;
        user.mfaOtpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
        await user.save();

        const mailOptions = {
          from: process.env.SENDER_EMAIL,
          to: user.email,
          subject: "Your MFA OTP",
          text: `Your login OTP is ${otp}. It is valid for 10 minutes.`
        };
        try { await transporter.sendMail(mailOptions); } catch (mailErr) { console.error("Mail Error (MFA OTP send):", mailErr.message); }
      } catch (e) {
        console.warn("MFA fallback generation failed", e?.message || e);
      }

      return res.status(202).json({
        success: true,
        decision: 'STEP_UP',
        reason: 'ML integration error - require step-up',
        email: user.email
      });
    }

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Logout Controller
// ========================
export const logout = (req, res) => {
  try {
    res.clearCookie('token', cookieOptions);
    return res.status(200).json({ success: true, message: "Logout successful" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Send Verification OTP
// ========================
export const sendVerifyOtp = async (req, res) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.isAccountVerified) {
      return res.status(400).json({ success: false, message: "Account already verified" });
    }

    const otp = generateOtp();
    const hashed = hashOtp(otp);
    user.verifyOtp = hashed;
    user.verifyOtpExpires = Date.now() + 24 * 60 * 60 * 1000;

    await user.save();

    const mailOptions = {
      from: process.env.SENDER_EMAIL,
      to: user.email,
      subject: "Account Verification OTP",
      text: `Your OTP for account verification is ${otp}. It is valid for 24 hours.\n\nBest regards,\nDP NETHA.`
    };

    try {
      await transporter.sendMail(mailOptions);
    } catch (mailErr) {
      console.error("Mail Error (Verify OTP):", mailErr.message);
    }

    res.status(200).json({ success: true, message: "OTP sent to your email" });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Verify Email
// ========================
export const verifyEmail = async (req, res) => {
  const { otp } = req.body;

  if (!otp) {
    return res.status(400).json({ success: false, message: "OTP is required" });
  }

  try {
    const userId = req.user?._id || req.userid;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized: No user ID found" });
    }

    const user = await UserModel.findById(userId).select('+verifyOtp +verifyOtpExpires');

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.verifyOtpExpires < Date.now()) {
      user.verifyOtp = '';
      user.verifyOtpExpires = undefined;
      await user.save();
      return res.status(400).json({ success: false, message: "OTP expired" });
    }

    if (hashOtp(otp) !== user.verifyOtp) {
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    user.isAccountVerified = true;
    user.verifyOtp = '';
    user.verifyOtpExpires = undefined;

    await user.save();

    res.status(200).json({ success: true, message: "Account verified successfully" });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Send Reset Password OTP
// ========================
export const sendResetOtp = async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  try {
    const user = await UserModel.findOne({ email });

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const otp = generateOtp();
    const hashed = hashOtp(otp);
    user.resetOtp = hashed;
    user.resetOtpExpires = Date.now() + 15 * 60 * 1000;

    await user.save();

    const mailOptions = {
      from: process.env.SENDER_EMAIL,
      to: user.email,
      subject: "Password Reset OTP",
      text: `Your OTP for password reset is ${otp}. It is valid for 15 minutes.`
    };

    try {
      await transporter.sendMail(mailOptions);
    } catch (mailErr) {
      console.error("Mail Error (Reset OTP):", mailErr.message);
    }

    return res.status(200).json({ success: true, message: "OTP sent to your email" });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Verify Reset OTP
// ========================
export const verifyResetOtp = async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ success: false, message: "Email and OTP are required" });
  }

  try {
    const user = await UserModel.findOne({ email }).select('+resetOtp +resetOtpExpires');

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.resetOtpExpires < Date.now()) {
      user.resetOtp = '';
      user.resetOtpExpires = undefined;
      await user.save();
      return res.status(400).json({ success: false, message: "OTP expired" });
    }

    if (hashOtp(otp) !== user.resetOtp) {
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    return res.status(200).json({ success: true, message: "OTP verified successfully" });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Final Step: Reset Password
// ========================
export const resetPassword = async (req, res) => {
  const { email, otp, newPassword } = req.body;

  if (!email || !otp || !newPassword) {
    return res.status(400).json({ success: false, message: "All fields are required" });
  }

  try {
    const user = await UserModel.findOne({ email }).select('+resetOtp +resetOtpExpires');

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    if (user.resetOtpExpires < Date.now()) {
      user.resetOtp = '';
      user.resetOtpExpires = undefined;
      await user.save();
      return res.status(400).json({ success: false, message: "OTP expired" });
    }

    if (hashOtp(otp) !== user.resetOtp) {
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.resetOtp = '';
    user.resetOtpExpires = undefined;

    await user.save();

    return res.status(200).json({ success: true, message: "Password has been reset successfully" });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// ===== NEW MFA APIs ====
// ========================

// Send (resend) MFA OTP to email (unprotected so front-end can request)
export const sendMfaOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: "Email required" });

    const user = await UserModel.findOne({ email });
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    const otp = generateOtp();
    const hashed = hashOtp(otp);
    user.mfaOtp = hashed;
    user.mfaOtpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
    await user.save();

    const mailOptions = {
      from: process.env.SENDER_EMAIL,
      to: user.email,
      subject: "Your MFA OTP (resend)",
      text: `Your login OTP is ${otp}. It is valid for 10 minutes.`
    };

    try { await transporter.sendMail(mailOptions); } catch (mailErr) { console.error("Mail Error (Send MFA OTP):", mailErr.message); }

    return res.status(200).json({ success: true, message: "OTP sent to your email" });
  } catch (error) {
    console.error("sendMfaOtp err", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Verify MFA OTP (finalize login)
export const verifyMfaOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ success: false, message: "Email and OTP required" });

    const user = await UserModel.findOne({ email }).select('+mfaOtp +mfaOtpExpires +password');
    if (!user) return res.status(404).json({ success: false, message: "User not found" });

    if (!user.mfaOtp || !user.mfaOtpExpires || user.mfaOtpExpires < Date.now()) {
      user.mfaOtp = '';
      user.mfaOtpExpires = undefined;
      await user.save().catch(()=>{});
      return res.status(400).json({ success: false, message: "OTP expired" });
    }

    if (hashOtp(otp) !== user.mfaOtp) {
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    // OTP valid -> clear mfa fields and create cookie token
    user.mfaOtp = '';
    user.mfaOtpExpires = undefined;
    await user.save();

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, cookieOptions);

    return res.status(200).json({ success: true, message: "MFA verified, login complete", token });
  } catch (error) {
    console.error("verifyMfaOtp error", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Get User Data
// ========================
export const getUserData = async (req, res) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({
      success: true,
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        isAccountVerified: user.isAccountVerified
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ========================
// Check if Authenticated
// ========================
export const isAuthenticated = (req, res) => {
  try {
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
