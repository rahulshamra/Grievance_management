import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' }
});
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('grievance_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.status === 401) {
    localStorage.removeItem('grievance_token');
    localStorage.removeItem('grievance_user');
    if (window.location.pathname !== '/login') window.location.href = '/login';
  }
  return Promise.reject(error);
});
export const getData = (response) => response.data?.data ?? response.data;
export const errorMessage = (error) => error.response?.data?.message || error.response?.data?.error || error.message || 'Something went wrong';
export const categoryLabels = {
  PAYMENT_DELAY: 'Payment delay', RFI_INSPECTION_DELAY: 'RFI / inspection delay',
  DRAWING_APPROVAL_DELAY: 'Drawing approval delay', LAND_SITE_HINDRANCE: 'Land / site hindrance',
  UTILITY_SHIFTING: 'Utility shifting', EXTENSION_OF_TIME: 'Extension of time', OTHER: 'Other'
};
export const statusLabels = {
  SUBMITTED: 'Submitted', ACKNOWLEDGED: 'Acknowledged', UNDER_REVIEW: 'Under review',
  AWAITING_CONTRACTOR: 'Awaiting contractor', RESOLVED: 'Resolved', CLOSED: 'Closed',
  REOPENED: 'Reopened', ESCALATED: 'Escalated', BREACHED: 'Breached'
};
export const roleLabels = { CONTRACTOR: 'Contractor', L1_OFFICER: 'L1 Package Engineer', L2_OFFICER: 'L2 Project Director', L3_OFFICER: 'L3 Chief Engineer', ADMIN: 'Administrator' };
export const money = (amount) => amount == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
export const dateTime = (value) => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '—';
