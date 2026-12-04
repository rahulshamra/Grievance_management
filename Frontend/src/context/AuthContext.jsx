import { createContext, useContext, useMemo, useState } from 'react';
import { api } from '../lib/api';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('grievance_user')); } catch { return null; } });
  const [loading, setLoading] = useState(false);
  async function login(email, password, companyName) {
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { email, password, companyName });
      localStorage.setItem('grievance_token', data.token);
      localStorage.setItem('grievance_user', JSON.stringify(data.user));
      setUser(data.user);
      return data.user;
    } finally { setLoading(false); }
  }
  function logout() { localStorage.removeItem('grievance_token'); localStorage.removeItem('grievance_user'); setUser(null); }
  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
