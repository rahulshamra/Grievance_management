import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, FileText, Info } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, categoryLabels, errorMessage, getData } from '../lib/api';
import { Alert, PageHeader } from '../components/Ui';

const categories = Object.keys(categoryLabels);

export default function NewGrievance() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ packageId: '', category: 'PAYMENT_DELAY', subject: '', description: '', amount: '', relatedReference: '' });
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [packageError, setPackageError] = useState('');
  const [duplicateCandidates, setDuplicateCandidates] = useState([]);
  const [files, setFiles] = useState([]);

  useEffect(() => {
    api.get('/packages')
      .then(response => setPackages(getData(response) || []))
      .catch(error => setPackageError(errorMessage(error)));
  }, []);

  function change(event) {
    setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
    setDuplicateCandidates([]);
  }

  async function createGrievance(duplicateOfId) {
    setError('');
    setLoading(true);
    try {
      const values = {
        ...form,
        amount: form.amount === '' ? undefined : Number(form.amount),
        duplicateOfId
      };
      const payload = new FormData();
      for (const [key, value] of Object.entries(values)) {
        if (value !== undefined && value !== '') payload.append(key, String(value));
      }
      files.forEach(file => payload.append('files', file));
      const { data } = await api.post('/grievances', payload, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      navigate(`/grievances/${data.data.id}`, {
        state: {
          created: true,
          duplicate: data.data.possibleDuplicate,
          acknowledgementLetterStatus: data.data.acknowledgementLetterStatus
        }
      });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setDuplicateCandidates([]);
    setLoading(true);
    try {
      const response = await api.post('/grievances/duplicates', {
        packageId: form.packageId,
        category: form.category,
        subject: form.subject
      });
      const candidates = getData(response) || [];
      if (candidates.length) {
        setDuplicateCandidates(candidates);
        return;
      }
      await createGrievance();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  function chooseFiles(event) {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 5) {
      setError('You can attach up to 5 files.');
      setFiles([]);
      event.target.value = '';
      return;
    }
    if (selected.some(file => file.size > 10 * 1024 * 1024)) {
      setError('Each attachment must be 10 MB or smaller.');
      setFiles([]);
      event.target.value = '';
      return;
    }
    setError('');
    setFiles(selected);
  }

  return <>
    <PageHeader
      eyebrow="NEW CASE"
      title="Submit a grievance"
      description="Share the issue details. Your case will be routed to the appropriate project officer."
      action={<Link to="/grievances" className="btn btn-secondary"><ArrowLeft size={16}/> Back to grievances</Link>}
    />
    {error && <Alert type="error">{error}</Alert>}
    {packageError && <Alert type="error">Unable to load project packages: {packageError}</Alert>}
    {duplicateCandidates.length > 0 && <section className="panel duplicate-panel">
      <h3>Similar grievances found</h3>
      <p>Review an earlier case and choose whether to link this submission or submit it separately.</p>
      {duplicateCandidates.map(candidate => <div className="duplicate-candidate" key={candidate.id}>
        <div>
          <Link className="table-id" to={`/grievances/${candidate.id}`} target="_blank" rel="noreferrer">
            {candidate.grievanceNumber}
          </Link>
          <b>{candidate.subject}</b>
          <small>{candidate.status.replaceAll('_', ' ')}</small>
        </div>
        <button className="btn btn-secondary" disabled={loading} onClick={() => createGrievance(candidate.id)}>
          Link and submit
        </button>
      </div>)}
      <button className="btn btn-primary" disabled={loading} onClick={() => createGrievance()}>
        Submit as a separate grievance
      </button>
    </section>}
    <div className="form-layout">
      <form className="panel grievance-form" onSubmit={submit}>
        <div className="form-section-title">
          <div className="section-icon"><FileText size={19}/></div>
          <div><h3>Grievance information</h3><p>Fields marked with * are required</p></div>
        </div>
        <div className="field-grid">
          <div className="field full">
            <label>Project package *</label>
            {packages.length
              ? <select name="packageId" value={form.packageId} onChange={change} required>
                <option value="">Select package</option>
                {packages.map(projectPackage => <option key={projectPackage.id} value={projectPackage.id}>
                  {projectPackage.code} — {projectPackage.name}
                </option>)}
              </select>
              : <>
                <input name="packageId" value={form.packageId} onChange={change} required placeholder="Enter your package ID"/>
                <small>{packageError ? 'Package lookup failed. You can enter a package ID manually.' : 'No packages were found for this contractor account.'}</small>
              </>}
          </div>
          <div className="field">
            <label>Grievance category *</label>
            <select name="category" value={form.category} onChange={change}>
              {categories.map(category => <option key={category} value={category}>{categoryLabels[category]}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Claim amount (₹)</label>
            <input name="amount" type="number" min="0" value={form.amount} onChange={change} placeholder="e.g. 150000"/>
            <small>Claims over ₹25 lakh are routed directly to a Level 2 officer.</small>
          </div>
          <div className="field full">
            <label>Subject *</label>
            <input name="subject" minLength="5" maxLength="200" required value={form.subject} onChange={change} placeholder="Briefly describe the issue"/>
          </div>
          <div className="field full">
            <label>Description *</label>
            <textarea name="description" minLength="10" required rows="6" value={form.description} onChange={change} placeholder="Explain what happened, when it started, and what resolution you are seeking..."/>
          </div>
          <div className="field full">
            <label>Related reference (optional)</label>
            <input name="relatedReference" maxLength="100" value={form.relatedReference} onChange={change} placeholder="Bill number, RFI number, letter reference, etc."/>
          </div>
          <div className="field full">
            <label>Supporting documents (optional)</label>
            <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.doc,.docx,.xls,.xlsx,.txt,.csv" onChange={chooseFiles}/>
            <small>PDF, image, Word, Excel, text or CSV files · up to 5 files, 10 MB each.</small>
            {files.length > 0 && <div className="selected-files">{files.map((file, index) =>
              <span key={`${file.name}-${index}`}><FileText size={13}/>{file.name}</span>
            )}</div>}
          </div>
        </div>
        <div className="form-actions">
          <Link to="/grievances" className="btn btn-secondary">Cancel</Link>
          <button disabled={loading} className="btn btn-primary">
            {loading ? 'Checking...' : 'Submit grievance'} <ArrowRight size={17}/>
          </button>
        </div>
      </form>
      <aside className="form-aside">
        <div className="info-card">
          <div className="info-heading"><Info size={18}/> What happens next?</div>
          <ol>
            <li><b>Submission</b><span>Your grievance is recorded with a unique reference number.</span></li>
            <li><b>Officer assignment</b><span>The system routes it based on package and category.</span></li>
            <li><b>SLA tracking</b><span>Acknowledgement and resolution deadlines are monitored.</span></li>
            <li><b>Updates</b><span>You can track status and respond if more information is requested.</span></li>
          </ol>
        </div>
        <div className="notice-card">
          <b>Before you submit</b>
          <p>Provide a clear subject and enough detail for the officer to understand the issue. Do not include confidential credentials or unrelated personal information.</p>
        </div>
      </aside>
    </div>
  </>;
}
