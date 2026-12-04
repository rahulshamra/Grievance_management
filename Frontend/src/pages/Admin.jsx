import { useEffect, useState } from 'react';
import { Building2, CalendarPlus, Clock3, PackagePlus, Settings, UserPlus } from 'lucide-react';
import './Admin.css';
import { api, categoryLabels, dateTime, errorMessage, getData, roleLabels } from '../lib/api';
import { Alert, PageHeader } from '../components/Ui';

const emptyRouting = { packageId: '', category: 'PAYMENT_DELAY', level1Id: '', level2Id: '', level3Id: '' };
const emptyAccount = { name: '', email: '', password: '', role: 'L1_OFFICER', companyId: '', companyName: '' };
const emptyPackage = { code: '', name: '', contractorId: '' };
const officerRoles = ['L1_OFFICER', 'L2_OFFICER', 'L3_OFFICER'];
const levels = [
  { field: 'level1Id', role: 'L1_OFFICER', label: 'Level 1 officer' },
  { field: 'level2Id', role: 'L2_OFFICER', label: 'Level 2 officer' },
  { field: 'level3Id', role: 'L3_OFFICER', label: 'Level 3 officer' }
];
const adminTools = [
  { id: 'accounts', label: 'Accounts', description: 'Add officers or contractors', icon: UserPlus },
  { id: 'packages', label: 'Packages', description: 'Add and view packages', icon: PackagePlus },
  { id: 'holidays', label: 'Holidays', description: 'Manage non-working dates', icon: CalendarPlus },
  { id: 'routing', label: 'Category and package routing', description: 'Assign officers by category', icon: Settings },
  { id: 'clock', label: 'Test clock', description: 'Simulate time and escalation', icon: Clock3 }
];

export default function Admin() {
  const [holidays, setHolidays] = useState([]);
  const [holiday, setHoliday] = useState({ date: '', name: '' });
  const [packages, setPackages] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [rules, setRules] = useState([]);
  const [routing, setRouting] = useState(emptyRouting);
  const [projectPackage, setProjectPackage] = useState(emptyPackage);
  const [account, setAccount] = useState(emptyAccount);
  const [companyMode, setCompanyMode] = useState('new');
  const [editingRule, setEditingRule] = useState(false);
  const [clock, setClock] = useState('');
  const [activeTool, setActiveTool] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [holidayResponse, packageResponse, officerResponse, routingResponse, companyResponse] = await Promise.all([
        api.get('/admin/holidays'),
        api.get('/packages'),
        api.get('/admin/officers'),
        api.get('/admin/routing'),
        api.get('/admin/companies')
      ]);
      setHolidays(getData(holidayResponse) || []);
      setPackages(getData(packageResponse) || []);
      setOfficers(getData(officerResponse) || []);
      setRules(getData(routingResponse) || []);
      setCompanies(getData(companyResponse) || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  useEffect(() => { load(); }, []);

  async function addHoliday(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post('/admin/holidays', holiday);
      const createdHoliday = getData(response);
      setHolidays(previous => [...previous, createdHoliday].sort((first, second) => first.date.localeCompare(second.date)));
      setHoliday({ date: '', name: '' });
      setMessage('Holiday added.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function createPackage(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post('/admin/packages', projectPackage);
      const createdPackage = getData(response);
      setPackages(previous => [...previous, createdPackage].sort((first, second) => first.code.localeCompare(second.code)));
      setProjectPackage(emptyPackage);
      setMessage(`Package ${createdPackage.code} added.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function removeHoliday(item) {
    if (!window.confirm(`Delete "${item.name}" from the holiday calendar?`)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.delete(`/admin/holidays/${item.id}`);
      setHolidays(previous => previous.filter(holidayItem => holidayItem.id !== item.id));
      setMessage(`${item.name} deleted.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function createAccount(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        name: account.name,
        email: account.email,
        password: account.password,
        role: account.role
      };
      if (companyMode === 'new') payload.companyName = account.companyName;
      else payload.companyId = account.companyId;
      const response = await api.post('/admin/users', payload);
      setAccount(emptyAccount);
      setMessage(`${roleLabels[response.data.data.role]} account created for ${response.data.data.name}.`);
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function saveRouting(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.post('/admin/routing', routing);
      setRouting(emptyRouting);
      setEditingRule(false);
      setMessage('Routing rule saved. Existing grievances keep their saved officer assignments.');
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function setTestClock(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post('/admin/test-clock', { currentTime: clock });
      const result = response.data.escalationRun;
      setMessage(`Simulated IST time: ${dateTime(response.data.simulatedTime)}. ${result.processed} escalation(s), ${result.autoClosed} automatic closure(s) applied.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function resetTestClock() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.delete('/admin/test-clock');
      setMessage(`Test clock reset to real server time: ${dateTime(response.data.simulatedTime)}.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function editRule(rule) {
    setRouting({
      packageId: rule.packageId,
      category: rule.category,
      level1Id: rule.level1Id,
      level2Id: rule.level2Id,
      level3Id: rule.level3Id
    });
    setEditingRule(true);
  }

  return <>
    <PageHeader eyebrow="SYSTEM CONFIGURATION" title="Administration" description="Choose a tool to manage accounts, packages, holidays, routing or the development test clock."/>
    {error && <Alert type="error">{error}</Alert>}
    {message && <Alert type="success">{message}</Alert>}
    <nav className="admin-tools" aria-label="Administration tools">
      {adminTools.map(({ id, label, description, icon: Icon }) => (
        <button key={id} type="button" className={`admin-tool${activeTool === id ? ' active' : ''}`} aria-expanded={activeTool === id} onClick={() => setActiveTool(activeTool === id ? '' : id)}>
          <Icon/>
          <span><b>{label}</b><small>{description}</small></span>
        </button>
      ))}
    </nav>

    {activeTool === 'accounts' && <section className="panel admin-panel">
      <div className="form-section-title"><div className="section-icon"><UserPlus/></div><div><h3>Add officer or contractor</h3><p>Create a login account. Passwords are stored securely as hashes.</p></div></div>
      <form className="field-grid" onSubmit={createAccount}>
        <div className="field"><label>Full name</label><input value={account.name} onChange={event => setAccount(previous => ({ ...previous, name: event.target.value }))} autoComplete="name" required maxLength={120}/></div>
        <div className="field"><label>Email</label><input type="email" value={account.email} onChange={event => setAccount(previous => ({ ...previous, email: event.target.value }))} autoComplete="email" required/></div>
        <div className="field"><label>Role</label><select value={account.role} onChange={event => setAccount(previous => ({ ...previous, role: event.target.value, companyId: '', companyName: '' }))}>{[...officerRoles, 'CONTRACTOR'].map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></div>
        <div className="field"><label>Initial password</label><input type="password" value={account.password} onChange={event => setAccount(previous => ({ ...previous, password: event.target.value }))} autoComplete="new-password" minLength={8} maxLength={72} required/><small>At least 8 characters. Share it securely with the account holder.</small></div>
        <div className="field full"><label>Company</label><select value={companyMode} onChange={event => setCompanyMode(event.target.value)}><option value="new">Enter a company name</option><option value="existing" disabled={!companies.length}>Select an existing company</option></select></div>
        {companyMode === 'new'
          ? <div className="field full"><label>Company name</label><input value={account.companyName} onChange={event => setAccount(previous => ({ ...previous, companyName: event.target.value, companyId: '' }))} maxLength={160} required/></div>
          : <div className="field full"><label>Existing company</label><select value={account.companyId} onChange={event => setAccount(previous => ({ ...previous, companyId: event.target.value, companyName: '' }))} required><option value="">Select company</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>}
        <div className="form-actions field full"><button className="btn btn-primary" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button></div>
      </form>
      <div className="admin-help"><Building2 size={16}/> Officer and contractor accounts need a company. Their company name is checked at sign-in; package setup remains separate.</div>
    </section>}

    {activeTool === 'packages' && <section className="panel admin-panel">
      <div className="form-section-title"><div className="section-icon"><PackagePlus/></div><div><h3>Add package</h3><p>Create a project package and assign it to a contractor company.</p></div></div>
      {!companies.length && <Alert type="info">Create a contractor account with a company first, then add its package here.</Alert>}
      <form className="field-grid" onSubmit={createPackage}>
        <div className="field"><label>Package code</label><input value={projectPackage.code} onChange={event => setProjectPackage(previous => ({ ...previous, code: event.target.value }))} required maxLength={40} placeholder="e.g. PKG-001"/></div>
        <div className="field"><label>Package name</label><input value={projectPackage.name} onChange={event => setProjectPackage(previous => ({ ...previous, name: event.target.value }))} required maxLength={160} placeholder="e.g. Highway widening"/></div>
        <div className="field full"><label>Contractor company</label><select value={projectPackage.contractorId} onChange={event => setProjectPackage(previous => ({ ...previous, contractorId: event.target.value }))} required disabled={!companies.length}><option value="">Select company</option>{companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
        <div className="form-actions field full"><button className="btn btn-primary" disabled={busy || !companies.length || !projectPackage.code.trim() || !projectPackage.name.trim() || !projectPackage.contractorId}>{busy ? 'Adding package...' : 'Add package'}</button></div>
      </form>
      <div className="holiday-list">
        {packages.map(item => <div key={item.id}><span><b>{item.code}</b><small>{item.name}</small></span><b>{companies.find(company => company.id === item.contractorId)?.name || 'Company'}</b></div>)}
        {!packages.length && <p className="muted">No packages configured.</p>}
      </div>
    </section>}

    {activeTool === 'holidays' && <section className="panel admin-panel">
      <div className="form-section-title"><div className="section-icon"><CalendarPlus/></div><div><h3>Holiday calendar</h3><p>These dates are excluded from working-day SLA calculations.</p></div></div>
      <form className="form-stack" onSubmit={addHoliday}>
        <label>Holiday name *</label><input value={holiday.name} onChange={event => setHoliday(previous => ({ ...previous, name: event.target.value }))} required maxLength={120} placeholder="e.g. Republic Day"/>
        <label>Date *</label><input type="date" value={holiday.date} onChange={event => setHoliday(previous => ({ ...previous, date: event.target.value }))} required/>
        <button className="btn btn-primary" disabled={busy || !holiday.name.trim() || !holiday.date}>{busy ? 'Adding holiday...' : 'Add holiday'}</button>
      </form>
      <div className="holiday-list">{holidays.map(item => <div key={item.id}><span>{item.name}</span><b>{dateTime(item.date)}</b><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => removeHoliday(item)}>Delete</button></div>)}{!holidays.length && <p className="muted">No holidays configured.</p>}</div>
    </section>}

    {activeTool === 'clock' && <section className="panel admin-panel">
      <div className="form-section-title"><div className="section-icon"><Clock3/></div><div><h3>Development test clock</h3><p>Use India Standard Time to test SLA deadlines and escalations.</p></div></div>
      <Alert type="warning">This control works only when the backend runs with NODE_ENV=development. Setting the clock immediately runs the escalation worker.</Alert>
      <form className="form-stack" onSubmit={setTestClock}>
        <label>Simulated date and time (IST)</label><input type="datetime-local" value={clock} onChange={event => setClock(event.target.value)} required/>
        <button className="btn btn-primary" disabled={busy}>Set time and run escalation</button>
      </form>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={resetTestClock}>Reset to real server time</button>
      <div className="admin-help"><Settings size={16}/> The worker also runs automatically every 30 seconds and resumes due cases after a server restart.</div>
    </section>}

    {activeTool === 'routing' && <section className="panel admin-panel routing-admin">
      <div className="form-section-title"><div className="section-icon"><Settings/></div><div><h3>Category and package routing</h3><p>Rules only affect newly submitted grievances. Existing cases retain their routing snapshot.</p></div></div>
      {(!packages.length || !officerRoles.every(role => officers.some(officer => officer.role === role))) && <Alert type="info">To save a routing rule, add a package and at least one officer for each level first.</Alert>}
      <form className="field-grid" onSubmit={saveRouting}>
        <div className="field"><label>Package</label><select value={routing.packageId} onChange={event => setRouting(previous => ({ ...previous, packageId: event.target.value }))} required><option value="">Select package</option>{packages.map(item => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></div>
        <div className="field"><label>Category</label><select value={routing.category} onChange={event => setRouting(previous => ({ ...previous, category: event.target.value }))}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        {levels.map(level => <div className="field" key={level.field}><label>{level.label}</label><select value={routing[level.field]} onChange={event => setRouting(previous => ({ ...previous, [level.field]: event.target.value }))} required><option value="">Select officer</option>{officers.filter(officer => officer.role === level.role).map(officer => <option key={officer.id} value={officer.id}>{officer.name}</option>)}</select></div>)}
        <div className="form-actions field full">
          {editingRule && <button type="button" className="btn btn-secondary" onClick={() => { setRouting(emptyRouting); setEditingRule(false); }}>Cancel edit</button>}
          <button className="btn btn-primary" disabled={busy || !packages.length || !officerRoles.every(role => officers.some(officer => officer.role === role))}>{editingRule ? 'Update routing rule' : 'Save routing rule'}</button>
        </div>
      </form>
      <div className="holiday-list">
        {rules.map(rule => <div className="routing-rule" key={rule.id}>
          <span><b>{rule.package.code} · {categoryLabels[rule.category] || rule.category}</b><small>L1 {rule.level1.name} · L2 {rule.level2.name} · L3 {rule.level3.name}</small></span>
          <button className="btn btn-secondary" onClick={() => editRule(rule)}>Edit</button>
        </div>)}
        {!rules.length && <p className="muted">No routing rules configured.</p>}
      </div>
    </section>}
  </>;
}
