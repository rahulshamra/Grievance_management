import { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, categoryLabels, dateTime, errorMessage, getData } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Alert, EmptyState, Loading, PageHeader, StatusBadge } from '../components/Ui';

export default function Grievances() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');

  useEffect(() => {
    api.get('/grievances')
      .then(response => setItems(getData(response) || []))
      .catch(requestError => setError(errorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => items.filter(grievance =>
    (status === 'ALL' || grievance.status === status) &&
    `${grievance.grievanceNumber} ${grievance.subject} ${grievance.package?.name || ''}`
      .toLowerCase().includes(search.toLowerCase())
  ), [items, status, search]);

  async function exportRegister() {
    setExporting(true);
    setError('');
    setMessage('');
    try {
      const response = await api.get('/admin/grievances/export', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `grievance-register-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setMessage('Grievance register exported to Excel.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setExporting(false);
    }
  }

  if (loading) return <Loading/>;

  return <>
    <PageHeader
      eyebrow="CASE MANAGEMENT"
      title="Grievances"
      description="Search, review and track grievance records."
      action={<div className="header-actions">
        {user.role === 'ADMIN' && <button className="btn btn-secondary" disabled={exporting} onClick={exportRegister}><Download size={16}/>{exporting ? 'Exporting...' : 'Export to Excel'}</button>}
        {user.role === 'CONTRACTOR' && <Link className="btn btn-primary" to="/grievances/new"><Plus size={17}/> Submit grievance</Link>}
      </div>}
    />
    {error && <Alert type="error">{error}</Alert>}
    {message && <Alert type="success">{message}</Alert>}
    <section className="panel table-panel">
      <div className="toolbar">
        <div className="search-box"><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by ID, subject or package..."/></div>
        <div className="filter-select"><SlidersHorizontal size={16}/><select value={status} onChange={event => setStatus(event.target.value)}><option value="ALL">All statuses</option>{['SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'AWAITING_CONTRACTOR', 'RESOLVED', 'CLOSED', 'REOPENED', 'ESCALATED', 'BREACHED'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></div>
      </div>
      {filtered.length
        ? <div className="table-scroll"><table><thead><tr><th>Grievance ID</th><th>Subject / Package</th><th>Category</th><th>Level</th><th>Assigned officer</th><th>Status</th><th>Current deadline</th></tr></thead><tbody>{filtered.map(grievance => <tr key={grievance.id}>
          <td><Link className="table-id" to={`/grievances/${grievance.id}`}>{grievance.grievanceNumber}</Link><small>{dateTime(grievance.createdAt)}</small></td>
          <td className="subject-cell">{grievance.subject}<small>{grievance.package?.name || grievance.package?.code || 'Package'}</small></td>
          <td>{categoryLabels[grievance.category] || grievance.category}</td>
          <td><span className="level-pill">L{grievance.currentLevel}</span></td>
          <td>{grievance.assignedOfficer?.name || '—'}</td>
          <td><StatusBadge status={grievance.status}/></td>
          <td>{dateTime(grievance.currentDeadline)}</td>
        </tr>)}</tbody></table></div>
        : <EmptyState title="No matching grievances" text="Try changing the search text or status filter."/>}
      <div className="table-footer">Showing {filtered.length} of {items.length} grievances</div>
    </section>
  </>;
}
