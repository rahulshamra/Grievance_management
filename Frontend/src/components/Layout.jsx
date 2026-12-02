import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, ClipboardList, LayoutDashboard, LogOut, PlusCircle, Settings, ShieldCheck, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { roleLabels } from '../lib/api';
export default function Layout() {
  const { user, logout } = useAuth(); const navigate = useNavigate(); const [open, setOpen] = useState(false);
  const contractor = user?.role === 'CONTRACTOR';
  const links = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/grievances', label: 'Grievances', icon: ClipboardList },
    ...(contractor ? [{ to: '/grievances/new', label: 'Submit grievance', icon: PlusCircle }] : []),
    { to: '/notifications', label: 'Notifications', icon: Bell },
    ...(user?.role === 'ADMIN' ? [{ to: '/admin', label: 'Administration', icon: Settings }] : [])
  ];
  function signOut() { logout(); navigate('/login'); }
  return <div className="app-shell">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><ShieldCheck size={21}/></div><div><b>ResolveDesk</b><small>Grievance management</small></div><button className="icon-btn mobile-close" onClick={() => setOpen(false)}><X/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{links.map(({to,label,icon:Icon,end}) => <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18}/><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="user-mini"><div className="avatar">{user?.name?.slice(0,1)?.toUpperCase()}</div><div className="user-meta"><b>{user?.name}</b><small>{roleLabels[user?.role] || user?.role}</small></div></div><button className="nav-link logout" onClick={signOut}><LogOut size={18}/>Sign out</button></div>
    </aside>
    {open && <button className="mobile-scrim" onClick={() => setOpen(false)} aria-label="Close menu"/>}
    <main className="main-area"><header className="topbar"><button className="icon-btn mobile-menu" onClick={() => setOpen(true)}><Menu/></button><div><span className="topbar-kicker">CONTRACTOR GRIEVANCE REDRESSAL</span><b>Service workspace</b></div><div className="topbar-right"><span className="online-dot"/> <span>System connected</span><div className="top-avatar">{user?.name?.slice(0,1)?.toUpperCase()}</div></div></header><div className="page-wrap"><Outlet/></div><footer className="footer">ResolveDesk <span>•</span> SLA-driven grievance redressal</footer></main>
  </div>;
}
