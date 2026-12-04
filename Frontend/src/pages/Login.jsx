import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';

export default function Login() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      await login(email, password, companyName);
      navigate('/');
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  return <div className="login-page">
    <div className="login-art">
      <Link to="/" className="login-brand"><span className="brand-mark"><ShieldCheck/></span><b>ResolveDesk</b></Link>
      <div className="login-message">
        <div className="eyebrow light">A CLEARER WAY FORWARD</div>
        <h1>Every concern deserves<br/><em>a clear resolution.</em></h1>
        <p>A transparent, time-bound grievance redressal platform for contractors and project teams.</p>
        <div className="login-features">
          <div><span>01</span> Track every grievance</div>
          <div><span>02</span> Stay ahead of SLA deadlines</div>
          <div><span>03</span> Keep decisions accountable</div>
        </div>
      </div>
      <div className="login-art-footer">Built for accountability. Designed for progress.</div>
    </div>
    <div className="login-panel">
      <div className="login-form-wrap">
        <Link to="/" className="mobile-login-brand"><ShieldCheck/> ResolveDesk</Link>
        <div className="eyebrow">WELCOME BACK</div>
        <h2>Sign in to your workspace</h2>
        <p className="muted">Enter your registered account details to continue.</p>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={submit} className="form-stack">
          <label>Email address</label>
          <div className="input-icon"><Mail size={17}/><input type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="you@company.com"/></div>
          <label>Password</label>
          <div className="input-icon"><LockKeyhole size={17}/><input type="password" value={password} onChange={event => setPassword(event.target.value)} required placeholder="Enter password"/></div>
          <label>Company name</label>
          <input type="text" value={companyName} onChange={event => setCompanyName(event.target.value)} maxLength={160} autoComplete="organization" placeholder="Required for contractors and officers"/>
          <small>Contractors and officers must enter their registered company name. Admins can leave this blank.</small>
          <button className="btn btn-primary btn-full" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'} <ArrowRight size={17}/></button>
        </form>
        <small className="login-legal">Access is role-based. Only grievances assigned or belonging to your account are available.</small>
      </div>
    </div>
  </div>;
}
