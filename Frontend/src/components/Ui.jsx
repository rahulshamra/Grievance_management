import { AlertCircle, CheckCircle2, Clock3, Info } from 'lucide-react';
import { statusLabels } from '../lib/api';
export function PageHeader({ eyebrow, title, description, action }) { return <div className="page-header"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="header-action">{action}</div>}</div>; }
export function StatusBadge({ status }) { return <span className={`status-badge status-${String(status || '').toLowerCase()}`}><i/>{statusLabels[status] || status || 'Unknown'}</span>; }
export function Alert({ type='info', children }) { const Icon = type === 'error' ? AlertCircle : type === 'success' ? CheckCircle2 : type === 'warning' ? Clock3 : Info; return <div className={`alert alert-${type}`}><Icon size={17}/><span>{children}</span></div>; }
export function EmptyState({ title='Nothing here yet', text='When information becomes available, it will appear here.' }) { return <div className="empty-state"><div className="empty-icon"><Info size={22}/></div><b>{title}</b><p>{text}</p></div>; }
export function Loading({ text='Loading...' }) { return <div className="loading"><span className="spinner"/>{text}</div>; }
