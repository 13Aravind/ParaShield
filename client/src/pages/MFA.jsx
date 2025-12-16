// client/src/pages/MFA.jsx
import React, { useState, useContext, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { AppContext } from '../context/AppContext.js';
import { collectClientSignals } from '../utils/collectClientSignals';

// backendUrl in AppContext should have no trailing slash, e.g. "http://localhost:3000"

const MFA = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { backendUrl, setIsLoggedIn, getUserData } = useContext(AppContext);

  const { email: initEmail = '', reason = '', riskScore = null } = location.state || {};
  const [email, setEmail] = useState(initEmail);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startCooldown = (seconds = 30) => {
    setResendCooldown(seconds);
    timerRef.current = setInterval(() => {
      setResendCooldown((s) => {
        if (s <= 1) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  // submitOtp: verifies OTP with backend and navigates to homepage on success
  const submitOtp = async (e) => {
    e.preventDefault();
    if (!email) return toast.error('Please provide email');
    setLoading(true);
    try {
      axios.defaults.withCredentials = true;

      const clientSignals = collectClientSignals({
        appName: 'app1',
        specialPrivilege: 0,
        deviceTrust: 0
      });

      const payload = { email, otp, reason, riskScore, ...clientSignals };

      const url = `${backendUrl}/api/auth/verify-mfa-otp`;
      // debug log (remove in production if desired)
      // eslint-disable-next-line no-console
      console.log('[MFA] POST', url, payload);

      const res = await axios.post(url, payload, { withCredentials: true });
      const data = res.data;
      // eslint-disable-next-line no-console
      console.log('[MFA] response', data);

      const decision = (data.decision || '').toUpperCase();

      // Handle cookie-based server flow: server sets HttpOnly cookie and may return decision: ALLOW
      if (data.success && decision === 'ALLOW') {
        setIsLoggedIn(true);
        // getUserData will use cookies (if backend set cookie)
        await getUserData?.();
        toast.success(data.message || 'MFA verified — Login successful');
        navigate('/homepage');
        return;
      }

      // Handle token-based server flow: server returns token in response body
      if (data.success && data.token) {
        // store token (temporary; HttpOnly cookie preferred in production)
        localStorage.setItem('auth_token', data.token);
        // set Authorization header for future axios calls (so getUserData works)
        axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;

        setIsLoggedIn(true);
        await getUserData?.();
        toast.success(data.message || 'MFA verified — Login successful');
        navigate('/homepage');
        return;
      }

      // If server indicates more steps (STEP_UP / challenge)
      if (data.status === 'challenge' || decision === 'STEP_UP') {
        toast.info('Additional verification required. Follow the next steps.');
        return;
      }

      // Blocked by policy
      if (data.success === false && decision === 'BLOCK') {
        toast.error('Login blocked by policy');
        return;
      }

      // Fallback messaging
      if (data.success) {
        toast.info(data.message || 'Processed — check next steps');
      } else {
        toast.error(data.message || 'MFA verification failed');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[MFA] submitOtp error:', err?.response || err.message);
      const server = err?.response?.data;
      const msg = server?.message || err.message || 'MFA error';
      if (server && server.decision && server.decision.toUpperCase() === 'BLOCK') {
        toast.error('Login blocked by policy');
      } else if (server && (server.status === 'challenge' || (server.decision || '').toUpperCase() === 'STEP_UP')) {
        toast.info('Step-up required — follow additional verification.');
      } else {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP (calls backend send-mfa-otp)
  const resendOtp = async () => {
    if (!email) return toast.error('Enter email to resend OTP');
    if (resendCooldown > 0) return toast.info(`Please wait ${resendCooldown}s before resending`);
    setLoading(true);
    try {
      axios.defaults.withCredentials = true;
      const url = `${backendUrl}/api/auth/send-mfa-otp`;
      // eslint-disable-next-line no-console
      console.log('[MFA] POST', url, { email });

      const { data } = await axios.post(url, { email }, { withCredentials: true });
      // eslint-disable-next-line no-console
      console.log('[MFA] resend response', data);

      if (data && data.success) {
        toast.success('OTP sent');
        startCooldown(30);
      } else {
        toast.error(data.message || 'Could not send OTP');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[MFA] resend error:', err?.response || err.message);
      toast.error(err?.response?.data?.message || err.message || 'Resend error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen px-6 bg-linear-to-br from-blue-200 to-purple-400">
      <div className="bg-slate-900 p-8 rounded-lg shadow-lg w-full sm:w-96 text-indigo-300">
        <h2 className="text-2xl font-semibold text-white text-center mb-2">Multi-Factor Verification</h2>
        <p className="text-center text-sm mb-4 text-gray-300">{reason || 'Enter the OTP sent to your email.'}</p>

        <form onSubmit={submitOtp}>
          <div className="mb-4 flex items-center gap-3 w-full px-4 py-2.5 rounded-full bg-[#333A5C]">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-transparent outline-none w-full text-white"
              type="email"
              placeholder="Email ID"
              required
            />
          </div>

          <div className="mb-4 flex items-center gap-3 w-full px-4 py-2.5 rounded-full bg-[#333A5C]">
            <input
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              className="bg-transparent outline-none w-full text-white"
              type="text"
              placeholder="Enter OTP"
              required
            />
          </div>

          <button disabled={loading} className="w-full py-2.5 rounded-full bg-linear-to-r from-indigo-500 to-indigo-900 text-white font-medium">
            {loading ? 'Processing...' : 'Verify'}
          </button>
        </form>

        <div className="flex justify-between items-center mt-4 text-xs text-gray-400">
          <button onClick={resendOtp} disabled={resendCooldown > 0 || loading} className="underline">
            {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
          </button>
          <button onClick={() => navigate('/login')} className="underline">Back to Login</button>
        </div>
      </div>
    </div>
  );
};

export default MFA;
