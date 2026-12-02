import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, CheckCircle2, CircleAlert, Clock3, FileText, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, categoryLabels, dateTime, errorMessage, getData } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Alert, EmptyState, Loading, PageHeader, StatusBadge } from '../components/Ui';

export default function Dashboard() {
  const { user } = useAuth();
  const [grievances, setGrievances] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const response = await api.get('/grievances');
        setGrievances(getData(response) || []);
        if (user.role !== 'CONTRACTOR') {
          const dashboardResponse = await api.get('/dashboard');
          setSummary(getData(dashboardResponse));
        }
      } catch (requestError) {
        setError(errorMessage(requestError));
      } finally {
        setLoading(false);
      }
    })();
  }, [user.role]);

  const open = grievances.filter(grievance => !['CLOSED', 'RESOLVED'].includes(grievance.status)).length;
  const resolved = grievances.filter(grievance => ['RESOLVED', 'CLOSED'].includes(grievance.status)).length;
  const recent = grievances.slice(0, 5);
  if (loading) return <Loading text="Preparing your dashboard..."/>;

  return <>
    <PageHeader
      eyebrow="OVERVIEW"
      title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${user.name.split(' ')[0]}`}
      description="Here is the latest activity in your grievance workspace."
      action={user.role === 'CONTRACTOR' && <Link className="btn btn-primary" to="/grievances/new"><Plus size={17}/> New grievance</Link>}
    />
    {error && <Alert type="error">{error}</Alert>}
    <div className="stat-grid">
      <div className="stat-card"><div className="stat-top"><span>Total grievances</span><div className="stat-icon blue"><FileText/></div></div><strong>{grievances.length}</strong><small>All records available to you</small></div>
      <div className="stat-card"><div className="stat-top"><span>Open grievances</span><div className="stat-icon amber"><Clock3/></div></div><strong>{open}</strong><small>Awaiting final closure</small></div>
      <div className="stat-card"><div className="stat-top"><span>Resolved / closed</span><div className="stat-icon green"><CheckCircle2/></div></div><strong>{resolved}</strong><small>Successfully completed</small></div>
      <div className="stat-card"><div className="stat-top"><span>Current role</span><div className="stat-icon purple"><Activity/></div></div><strong className="role-stat">{user.role.replace('_', ' ')}</strong><small>Role-based workspace access</small></div>
    </div>

    {summary && <>
      <section className="panel dashboard-metrics">
        <div className="section-heading"><div><h3>Operational snapshot</h3><p>Live metrics returned by the grievance service</p></div><span className="live-label"><i/> LIVE</span></div>
        <div className="metric-row">
          <div><small>Open total</small><b>{summary.openTotal ?? 0}</b></div>
          <div><small>Breach rate</small><b>{((summary.breachRate || 0) * 100).toFixed(1)}%</b></div>
          <div><small>Avg. resolution</small><b>{Number(summary.averageResolutionWorkingDays || 0).toFixed(1)} <small>working days</small></b></div>
        </div>
        <div className="split-metrics">
          <div>
            <h4>Open by level</h4>
            {(summary.openByLevel || []).length
              ? summary.openByLevel.map(item => <div className="bar-line" key={item.name}><span>Level {item.name}</span><div><i style={{ width: `${Math.min(100, (item.count / Math.max(summary.openTotal, 1)) * 100)}%` }}/></div><b>{item.count}</b></div>)
              : <p className="muted">No open records</p>}
          </div>
          <div>
            <h4>Open by category</h4>
            {(summary.openByCategory || []).length
              ? summary.openByCategory.map(item => <div className="category-line" key={item.name}><span>{categoryLabels[item.name] || item.name}</span><b>{item.count}</b></div>)
              : <p className="muted">No open records</p>}
          </div>
        </div>
      </section>
      <section className="panel dashboard-metrics">
        <div className="split-metrics">
          <div>
            <h4>Ageing buckets (working days)</h4>
            {(summary.ageingBuckets || []).map(bucket => <div className="category-line" key={bucket.name}><span>{bucket.name} days</span><b>{bucket.count}</b></div>)}
          </div>
          <div>
            <h4>Breach rate by officer</h4>
            {(summary.breachRateByOfficer || []).length
              ? summary.breachRateByOfficer.map(officer => <div className="category-line" key={officer.officerId}><span>{officer.officerName} ({officer.role.replace('_OFFICER', '')}, {officer.breached}/{officer.total})</span><b>{(officer.rate * 100).toFixed(1)}%</b></div>)
              : <p className="muted">No officer records</p>}
          </div>
        </div>
      </section>
    </>}

    <section className="panel table-panel">
      <div className="section-heading"><div><h3>Recent grievances</h3><p>Your latest submitted and assigned cases</p></div><Link to="/grievances" className="text-link">View all <ArrowUpRight size={15}/></Link></div>
      {recent.length
        ? <div className="table-scroll"><table><thead><tr><th>Grievance</th><th>Subject</th><th>Category</th><th>Status</th><th>Deadline</th></tr></thead><tbody>
          {recent.map(grievance => <tr key={grievance.id}>
            <td><Link className="table-id" to={`/grievances/${grievance.id}`}>{grievance.grievanceNumber}</Link><small>{dateTime(grievance.createdAt)}</small></td>
            <td className="subject-cell">{grievance.subject}</td>
            <td>{categoryLabels[grievance.category] || grievance.category}</td>
            <td><StatusBadge status={grievance.status}/></td>
            <td>{dateTime(grievance.currentDeadline)}</td>
          </tr>)}
        </tbody></table></div>
        : <EmptyState title="No grievances yet" text={user.role === 'CONTRACTOR' ? 'Submit your first grievance to start tracking its resolution.' : 'No grievances are currently visible to this account.'}/>}
    </section>
    <div className="dashboard-note"><CircleAlert size={17}/><span>Deadlines are calculated by the backend SLA rules. All displayed times use India Standard Time.</span></div>
  </>;
}
