import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, LockKeyhole, Mail, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api';
export default function Login() {
  const { login, loading } = useAuth(); const navigate = useNavigate();
  const [email,setEmail]=useState('contractor@example.com'); const [password,setPassword]=useState('Password@123'); const [error,setError]=useState('');
  async function submit(e){e.preventDefault();setError('');try{const u=await login(email,password);navigate(u.role==='CONTRACTOR'?'/':'/');}catch(err){setError(errorMessage(err));}}
  return <div className="login-page"><div className="login-art"><div className="login-brand"><div className="brand-mark"><ShieldCheck/></div><b>ResolveDesk</b></div><div className="login-message"><div className="eyebrow light">A CLEARER WAY FORWARD</div><h1>Every concern deserves<br/><em>a clear resolution.</em></h1><p>A transparent, time-bound grievance redressal platform for contractors and project teams.</p><div className="login-features"><div><span>01</span> Track every grievance</div><div><span>02</span> Stay ahead of SLA deadlines</div><div><span>03</span> Keep decisions accountable</div></div></div><div className="login-art-footer">Built for accountability. Designed for progress.</div></div>
    <div className="login-panel"><div className="login-form-wrap"><div className="mobile-login-brand"><ShieldCheck/> ResolveDesk</div><div className="eyebrow">WELCOME BACK</div><h2>Sign in to your workspace</h2><p className="muted">Enter your registered account details to continue.</p>
      {error&&<div className="alert alert-error">{error}</div>}
      <form onSubmit={submit} className="form-stack"><label>Email address</label><div className="input-icon"><Mail size={17}/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@company.com"/></div><label>Password</label><div className="input-icon"><LockKeyhole size={17}/><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Enter password"/></div><button className="btn btn-primary btn-full" disabled={loading}>{loading?'Signing in...':'Sign in'} <ArrowRight size={17}/></button></form>
      <div className="demo-box"><b>Demo accounts</b><p>All demo accounts use password <code>Password@123</code></p><div className="demo-grid"><button onClick={()=>setEmail('contractor@example.com')}>Contractor</button><button onClick={()=>setEmail('l1@example.com')}>L1 Officer</button><button onClick={()=>setEmail('l2@example.com')}>L2 Officer</button><button onClick={()=>setEmail('l3@example.com')}>L3 Officer</button><button onClick={()=>setEmail('admin@example.com')}>Admin</button></div></div>
      <small className="login-legal">Access is role-based. Only grievances assigned or belonging to your account are available.</small></div></div></div>;
}
