// client/src/pages/Login.jsx
import React, { useState, useContext, useEffect } from 'react';
import { assets } from '../assets/assets';
import { useNavigate } from 'react-router-dom';
import { AppContext } from '../context/AppContext.js';
import axios from 'axios';
import { toast } from 'react-toastify';
import { collectClientSignals } from '../utils/collectClientSignals';

// NOTE: make sure backendUrl in AppContext ends with no trailing slash, e.g. "http://localhost:3000"

const Login = () => {
  const navigate = useNavigate();
  const { backendUrl, setIsLoggedIn, getUserData } = useContext(AppContext);

  const [state, setState] = useState('Login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // Set a page-load start time for session duration
  useEffect(() => {
    if (!window.__parashield_login_start_ts) window.__parashield_login_start_ts = performance.now();
  }, []);

  const onSubmitHandler = async (e) => {
    try {
      e.preventDefault();
      setLoading(true);
      axios.defaults.withCredentials = true;

      if (state === 'Sign Up') {
        const { data } = await axios.post(backendUrl + '/api/auth/register', {
          name,
          email,
          password,
        });

        if (data.success) {
          setIsLoggedIn(true);
          getUserData?.();
          navigate('/');
        } else {
          toast.error(data.message || 'Register failed');
        }
        setLoading(false);
        return;
      }

      // Login path:
      // Collect client signals and merge into request body
      const clientSignals = collectClientSignals({
        appName: 'app1',
        specialPrivilege: 0,
        deviceTrust: 0
      });

      const body = {
        email,
        password,
        ...clientSignals
      };

      // call backend
      const { data } = await axios.post(backendUrl + '/api/auth/login', body, {
        withCredentials: true
      });

      // Handle backend responses:
      // - ALLOW -> success token set via cookie; backend returns success true
      // - STEP_UP -> backend returns status: 'challenge' (202) and next_step: 'MFA'
      // - BLOCK -> backend returns 403
      if (data.success && (data.decision || '').toUpperCase() === 'ALLOW') {
        setIsLoggedIn(true);
        await getUserData?.();
        toast.success('Login successful');
        navigate('/homepage');
        setLoading(false);
        return;
      }

      // step-up challenge
      if (data.status === 'challenge' || (data.decision || '').toUpperCase() === 'STEP_UP') {
        toast.info('Step-up required: please complete MFA');
        // navigate to your MFA page / flow
        // Pass along server-provided details if needed
        navigate('/mfa', { state: { email, reason: data.message, riskScore: data.riskScore } });
        setLoading(false);
        return;
      }

      // block (may be 403)
      if (data.success === false && (data.decision || '').toUpperCase() === 'BLOCK') {
        toast.error('Login blocked by policy');
        setLoading(false);
        return;
      }

      // fallback
      if (data.success) {
        // sometimes backend returns success:true but asks to do something
        toast.info(data.message || 'Login processed — check next steps');
      } else {
        toast.error(data.message || 'Login failed');
      }

    } catch (error) {
      // Axios can throw for 4xx/5xx - respond gracefully
      const msg = error?.response?.data?.message || error.message || 'Login error';
      // If server returned blocked decision in body, show it
      const server = error?.response?.data;
      if (server && server.decision && server.decision.toUpperCase() === 'BLOCK') {
        toast.error('Login blocked by policy');
      } else if (server && (server.status === 'challenge' || (server.decision || '').toUpperCase() === 'STEP_UP')) {
        toast.info('Step-up required — redirecting to MFA');
        navigate('/mfa', { state: { email, reason: server.message, riskScore: server.riskScore } });
      } else {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className='flex items-center justify-center min-h-screen px-6 sm:px-0 bg-linear-to-br from-blue-200 to-purple-400'>
      <div
        className="absolute left-5 sm:left-20 top-5 w-40 sm:w-48 cursor-pointer"
        onClick={() => navigate('/')}
      >
        {/* logo svg */}
        <svg width="200" height="50" viewBox="0 0 250 50" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g transform="scale(1.3)">
            <path d="M41.4286 11H58L43.6883 35.1039H27.1169L41.4286 11Z" fill="#1E28FF"/>
            <path d="M26.3636 11H38.4156L24.1039 35.1039H12.0519L26.3636 11Z" fill="#5B62F6"/>
            <path d="M14.3117 11H23.3506L9.03896 35.1039H0L14.3117 11Z" fill="#8E93FF"/>
          </g>
          <text x="85" y="45" fontSize="34" fontWeight="600" fontFamily="Inter, Arial, sans-serif" fill="#3F3F3F">
            ParaShield
          </text>
        </svg>
      </div>

      <div className='bg-slate-900 p-10 rounded-lg shadow-lg w-full sm:w-96 text-indigo-300 text-sm'>
        <h2 className='text-3xl font-semi-bold text-white text-center mb-3'>
          {state === 'Sign Up' ? 'Create account' : 'Login'}
        </h2>
        <p className='text-center text-sm mb-6'>
          {state === 'Sign Up' ? 'Create your account' : 'Login to your account'}
        </p>

        <form onSubmit={onSubmitHandler}>
          {state === 'Sign Up' && (
            <div className='mb-4 flex items-center gap-3 w-full px-5 py-2.5 rounded-full bg-[#333A5C]'>
              <img src={assets.person_icon} alt='' />
              <input onChange={(e) => setName(e.target.value)} value={name} className='bg-transparent outline-none' type='text' placeholder='Full Name' required />
            </div>
          )}

          <div className='mb-4 flex items-center gap-3 w-full px-5 py-2.5 rounded-full bg-[#333A5C]'>
            <img src={assets.mail_icon} alt='' />
            <input onChange={(e) => setEmail(e.target.value)} value={email} className='bg-transparent outline-none' type='email' placeholder='Email ID' required />
          </div>
          <div className='mb-4 flex items-center gap-3 w-full px-5 py-2.5 rounded-full bg-[#333A5C]'>
            <img src={assets.lock_icon} alt='' />
            <input onChange={(e) => setPassword(e.target.value)} value={password} className='bg-transparent outline-none' type='password' placeholder='Password' required />
          </div>

          {/* Only show Forgot Password on Login */}
          {state === 'Login' && (
            <p onClick={() => navigate('/reset-password')} className='mb-4 text-indigo-500 cursor-pointer'>
              Forgot Password?
            </p>
          )}

          <button disabled={loading} className='w-full py-2.5 rounded-full bg-linear-to-r from-indigo-500 to-indigo-900 text-white font-medium cursor-pointer'>
            {loading ? 'Processing...' : state}
          </button>
        </form>

        {state === 'Sign Up' ? (
          <p className='text-gray-400 text-center text-xs mt-4 cursor-pointer'>
            Already have an account?{' '}
            <span onClick={() => setState('Login')} className='text-blue-400 cursor-pointer underline'>Login here</span>
          </p>
        ) : (
          <p className='text-gray-400 text-center text-xs mt-4 cursor-pointer'>
            Don't have an account?{' '}
            <span onClick={() => setState('Sign Up')} className='text-blue-400 cursor-pointer underline'>Sign Up</span>
          </p>
        )}
      </div>
    </div>
  );
};

export default Login;
