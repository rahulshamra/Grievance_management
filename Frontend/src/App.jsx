import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Grievances from './pages/Grievances';
import NewGrievance from './pages/NewGrievance';
import GrievanceDetail from './pages/GrievanceDetail';
import Notifications from './pages/Notifications';
import Admin from './pages/Admin';
import { Loading } from './components/Ui';
function Protected(){const {user}=useAuth();return user?<Layout/>:<Landing/>;}
function AdminOnly(){const {user}=useAuth();return user?.role==='ADMIN'?<Admin/>:<Navigate to="/" replace/>;}
function ContractorOnly(){const {user}=useAuth();return user?.role==='CONTRACTOR'?<NewGrievance/>:<Navigate to="/" replace/>;}
function AppRoutes(){const {user}=useAuth();if(user===undefined)return <Loading/>;return <Routes><Route path="/login" element={user?<Navigate to="/" replace/>:<Login/>}/><Route element={<Protected/>}><Route index element={<Dashboard/>}/><Route path="grievances" element={<Grievances/>}/><Route path="grievances/new" element={<ContractorOnly/>}/><Route path="grievances/:id" element={<GrievanceDetail/>}/><Route path="notifications" element={<Notifications/>}/><Route path="admin" element={<AdminOnly/>}/></Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes>;}
export default function App(){return <BrowserRouter><AuthProvider><AppRoutes/></AuthProvider></BrowserRouter>;}
