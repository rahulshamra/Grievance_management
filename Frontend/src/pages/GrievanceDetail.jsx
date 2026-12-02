import { useEffect, useState } from 'react';
import { Activity, ArrowLeft, ArrowRightLeft, CalendarClock, CheckCircle2, Clock3, Download, FileText, History, Play, Send, ShieldAlert, ShieldCheck, Star, Upload, UserRound } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, categoryLabels, dateTime, errorMessage, getData, money, roleLabels, statusLabels } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Alert, Loading, PageHeader, StatusBadge } from '../components/Ui';

const officerTransitions = {
  SUBMITTED: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'AWAITING_CONTRACTOR', 'RESOLVED'],
  ACKNOWLEDGED: ['UNDER_REVIEW', 'AWAITING_CONTRACTOR', 'RESOLVED'],
  UNDER_REVIEW: ['ACKNOWLEDGED', 'AWAITING_CONTRACTOR', 'RESOLVED'],
  AWAITING_CONTRACTOR: ['UNDER_REVIEW', 'RESOLVED'],
  REOPENED: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'AWAITING_CONTRACTOR', 'RESOLVED'],
  ESCALATED: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'AWAITING_CONTRACTOR', 'RESOLVED'],
  BREACHED: ['UNDER_REVIEW', 'RESOLVED']
};

const auditReferenceKinds = {
  userId: 'users',
  assignedOfficerId: 'users',
  createdById: 'users',
  authorId: 'users',
  oldOfficerId: 'users',
  newOfficerId: 'users',
  previousOfficerId: 'users',
  contractorId: 'companies',
  packageId: 'packages',
  grievanceId: 'grievances',
  possibleDuplicateId: 'grievances'
};

function auditLabel(value) {
  return String(value || 'Unknown event').replaceAll('_', ' ');
}

function auditFieldLabel(key) {
  const labels = {
    acknowledgementDeadline: 'Acknowledgement deadline',
    assignedOfficerId: 'Assigned officer',
    acknowledgedAt: 'Acknowledged at',
    amount: 'Claim amount',
    category: 'Category',
    closedAt: 'Closed at',
    contractorId: 'Contractor',
    createdById: 'Created by',
    currentDeadline: 'Current deadline',
    currentLevel: 'Current level',
    currentTime: 'Clock time',
    deadline: 'Deadline',
    description: 'Description',
    grievanceId: 'Grievance',
    isInternal: 'Visibility',
    level: 'Level',
    name: 'Name',
    newOfficerId: 'New officer',
    noteId: 'Note',
    oldOfficerId: 'Previous officer',
    originalDeadline: 'Original deadline',
    packageId: 'Package',
    pausedAt: 'SLA paused at',
    pausedDays: 'Paused working days',
    pausedWorkingDays: 'Paused working days',
    possibleDuplicateId: 'Related grievance',
    resolutionReply: 'Resolution reply',
    resolvedAt: 'Resolved at',
    status: 'Status',
    subject: 'Subject',
    submittedAt: 'Submitted at'
  };
  if (labels[key]) return labels[key];
  return String(key || 'Value').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase());
}

function auditReferenceText(kind, id, references) {
  const reference = references?.[kind]?.[id];
  if (!reference) return 'Related record unavailable';
  if (kind === 'users') return `${reference.name}${reference.role ? ` (${roleLabels[reference.role] || auditLabel(reference.role)})` : ''}`;
  if (kind === 'companies') return reference.name;
  if (kind === 'packages') return [reference.code, reference.name].filter(Boolean).join(' — ');
  if (kind === 'grievances') return reference.grievanceNumber;
  return 'Related record unavailable';
}

function auditValue(key, value, references) {
  if (value == null) return 'Not set';
  const referenceKind = auditReferenceKinds[key];
  if (referenceKind) return auditReferenceText(referenceKind, value, references);
  if (/Id$/i.test(key) || key === 'id') return 'Related record recorded';
  if (key === 'status') return statusLabels[value] || auditLabel(value);
  if (key === 'category') return categoryLabels[value] || auditLabel(value);
  if (key === 'role') return roleLabels[value] || auditLabel(value);
  if (key === 'level' || key === 'currentLevel') return `Level ${value}`;
  if (key === 'amount' && typeof value === 'number') return money(value);
  if (key === 'isInternal' && typeof value === 'boolean') return value ? 'Internal' : 'External';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString('en-IN');
  if (typeof value === 'string' && /(?:At|Deadline|Date|Time)$/i.test(key)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : dateTime(parsed);
  }
  return String(value);
}

function auditRows(value, references) {
  if (value == null) return [{ label: 'Value', value: 'Not set' }];
  if (typeof value !== 'object') return [{ label: 'Value', value: auditValue('value', value, references) }];
  const rows = [];
  function collect(item, prefix = '') {
    if (Array.isArray(item)) {
      if (item.length) {
        const values = item.filter(value => typeof value === 'string');
        rows.push({ label: prefix || 'Items', value: values.length ? values.join(', ') : `${item.length} item(s)` });
      }
      return;
    }
    if (!item || typeof item !== 'object') {
      rows.push({ label: prefix || 'Value', value: auditValue(prefix.split('.').pop() || 'value', item, references) });
      return;
    }
    for (const [key, child] of Object.entries(item)) {
      if (key === 'id') continue;
      const label = prefix ? `${prefix}.${auditFieldLabel(key)}` : auditFieldLabel(key);
      if (child && typeof child === 'object') collect(child, label);
      else rows.push({ label, value: auditValue(key, child, references) });
    }
  }
  collect(value);
  return rows.length ? rows : [{ label: 'Value', value: 'Not set' }];
}

function auditSummary(entry, references) {
  const oldValue = entry.oldValue || {};
  const newValue = entry.newValue || {};
  switch (entry.action) {
    case 'GRIEVANCE_CREATED':
      return `Grievance created successfully${newValue.category ? ` · ${categoryLabels[newValue.category] || auditLabel(newValue.category)}` : ''}${newValue.status ? ` · ${statusLabels[newValue.status] || auditLabel(newValue.status)}` : ''}${newValue.amount != null ? ` · ${money(newValue.amount)}` : ''}.`;
    case 'STATUS_CHANGED':
      return oldValue.status || newValue.status
        ? `Status changed from ${statusLabels[oldValue.status] || auditLabel(oldValue.status || 'Not set')} to ${statusLabels[newValue.status] || auditLabel(newValue.status || 'Not set')}.`
        : 'Grievance status or SLA details were updated.';
    case 'ESCALATED':
      return `Grievance escalated from ${oldValue.level ? `Level ${oldValue.level}` : 'the previous level'} to ${newValue.level ? `Level ${newValue.level}` : 'the next level'}.`;
    case 'SLA_PAUSED':
      return 'SLA clock paused while awaiting contractor information.';
    case 'SLA_RESUMED': {
      const pausedDays = newValue.pausedDays ?? newValue.pausedWorkingDays;
      return `Contractor replied and the SLA pause ended${pausedDays != null ? ` · ${pausedDays} paused working day(s)` : ''}.`;
    }
    case 'SLA_BREACHED':
    case 'BREACH_RECORDED':
      return `SLA deadline missed${newValue.level || oldValue.level ? ` at Level ${newValue.level || oldValue.level}` : ''}${newValue.assignedOfficerId ? ` · ${auditReferenceText('users', newValue.assignedOfficerId, references)}` : ''}.`;
    case 'AUTO_CLOSED':
      return 'Grievance automatically closed after the response period.';
    case 'NOTE_ADDED':
      return newValue.isInternal === false ? 'Note added.' : 'Internal note added.';
    case 'INTERNAL_ATTACHMENT_ADDED':
      return `Internal attachment added${newValue.fileName ? ` · ${newValue.fileName}` : ''}.`;
    case 'HOLIDAY_CREATED':
      return `Holiday added${newValue.name ? ` · ${newValue.name}` : ''}.`;
    case 'TEST_CLOCK_CHANGED':
      return 'Development test clock changed.';
    case 'TEST_CLOCK_RESET':
      return 'Development test clock reset to server time.';
    case 'PACKAGE_CREATED':
      return `Package created${newValue.code ? ` · ${newValue.code}` : ''}${newValue.name ? ` — ${newValue.name}` : ''}.`;
    case 'ROUTING_RULE_CREATED':
      return 'Package and category routing rule created.';
    case 'ROUTING_RULE_UPDATED':
      return 'Package and category routing rule updated.';
    case 'INFORMATION_REQUESTED':
      return `Additional information requested${newValue.message ? `: ${newValue.message}` : '.'}`;
    case 'CONTRACTOR_RESPONSE_SUBMITTED':
      return 'Contractor provided additional information.';
    case 'CONTRACTOR_ATTACHMENTS_ADDED':
      return `Contractor uploaded ${newValue.fileNames?.length || 0} supporting file(s).`;
    default:
      return 'Audit event recorded.';
  }
}

function auditIcon(action) {
  if (action === 'SLA_BREACHED' || action === 'BREACH_RECORDED') return ShieldAlert;
  if (action === 'SLA_PAUSED' || action === 'SLA_RESUMED' || action?.startsWith('TEST_CLOCK_')) return Clock3;
  if (action === 'STATUS_CHANGED' || action === 'ESCALATED') return ArrowRightLeft;
  if (action === 'GRIEVANCE_CREATED' || action === 'PACKAGE_CREATED') return CheckCircle2;
  if (action === 'NOTE_ADDED' || action === 'INTERNAL_ATTACHMENT_ADDED') return FileText;
  if (action?.startsWith('ROUTING_RULE_') || action === 'HOLIDAY_CREATED') return Activity;
  return History;
}

function AuditValueGroup({ title, value, references }) {
  return <div className="audit-value-group">
    <h4>{title}</h4>
    <dl>{auditRows(value, references).map((row, index) =>
      <div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.value}</dd></div>
    )}</dl>
  </div>;
}

export default function GrievanceDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const [grievance, setGrievance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [responseMessage, setResponseMessage] = useState('');
  const [responseFiles, setResponseFiles] = useState([]);
  const [satisfactionRating, setSatisfactionRating] = useState(0);
  const [acknowledgementPending, setAcknowledgementPending] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const contractor = user.role === 'CONTRACTOR';

  async function refresh() {
    const response = await api.get(`/grievances/${id}`);
    setGrievance(getData(response));
  }

  useEffect(() => {
    setSatisfactionRating(0);
    setAcknowledgementPending(location.state?.acknowledgementLetterStatus === 'PENDING');
    refresh().catch(requestError => setError(errorMessage(requestError))).finally(() => setLoading(false));
  }, [id, location.state?.acknowledgementLetterStatus]);

  async function updateStatus(status) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.patch(`/grievances/${id}/status`, {
        status,
        reply: status === 'RESOLVED' ? reply : undefined,
        requestMessage: status === 'AWAITING_CONTRACTOR' ? requestMessage : undefined,
        satisfactionRating: status === 'CLOSED' ? satisfactionRating : undefined
      });
      setReply('');
      setRequestMessage('');
      await refresh();
      setMessage(`Status updated to ${status.replaceAll('_', ' ').toLowerCase()}.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function addNote(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post(`/grievances/${id}/notes`, { body: note, isInternal: true });
      setNote('');
      await refresh();
      setMessage('Internal note added.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function uploadAttachment(event) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      await api.post(`/grievances/${id}/attachments`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
      setFile(null);
      event.target.reset();
      await refresh();
      setMessage('Internal attachment uploaded.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment(attachment) {
    setBusy(true);
    setError('');
    try {
      const response = await api.get(`/grievances/attachments/${attachment.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadAcknowledgement() {
    setBusy(true);
    setError('');
    try {
      const response = await api.get(`/grievances/${id}/acknowledgement`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `acknowledgement-${grievance.grievanceNumber}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setAcknowledgementPending(false);
      setMessage('Acknowledgement letter downloaded.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function clockAction(event) {
    event.preventDefault();
    if (responseFiles.length > 5 || responseFiles.some(file => file.size > 10 * 1024 * 1024)) {
      setError('Attach no more than 5 files, with each file 10 MB or smaller.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = new FormData();
      payload.append('message', responseMessage);
      responseFiles.forEach(file => payload.append('files', file));
      await api.post(`/grievances/${id}/resume`, payload, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setResponseMessage('');
      setResponseFiles([]);
      event.target.reset();
      await refresh();
      setMessage('Your response was submitted and the grievance returned to Under Review.');
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function chooseResponseFiles(event) {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 5 || selected.some(file => file.size > 10 * 1024 * 1024)) {
      setError('Attach no more than 5 files, with each file 10 MB or smaller.');
      setResponseFiles([]);
      event.target.value = '';
      return;
    }
    setError('');
    setResponseFiles(selected);
  }

  if (loading) return <Loading text="Loading grievance details..."/>;
  if (error && !grievance) return <Alert type="error">{error}</Alert>;
  if (!grievance) return null;

  const canManage = !contractor && (user.role === 'ADMIN' || grievance.assignedOfficerId === user.id);
  const publicNotes = (grievance.notes || []).filter(item => !item.isInternal);
  const publicAttachments = (grievance.attachments || []).filter(item => !item.isInternal);
  const internalNotes = (grievance.notes || []).filter(item => item.isInternal);
  const internalAttachments = (grievance.attachments || []).filter(item => item.isInternal);
  const canContractorClose = contractor && grievance.status === 'RESOLVED';
  const reopenAt = grievance.closedAt || grievance.resolvedAt;
  const canContractorReopen = contractor && ['RESOLVED', 'CLOSED'].includes(grievance.status) &&
    reopenAt && Date.now() - new Date(reopenAt).getTime() <= 10 * 86400000;

  return <>
    <PageHeader eyebrow="GRIEVANCE RECORD" title={grievance.grievanceNumber} description={grievance.subject} action={<Link to="/grievances" className="btn btn-secondary"><ArrowLeft size={16}/> Back</Link>}/>
    {location.state?.created && <Alert type="success">Your grievance has been submitted successfully.</Alert>}
    {acknowledgementPending && <Alert type="warning">The grievance was created, but the acknowledgement letter could not be saved yet. Use the download button to retry.</Alert>}
    {error && <Alert type="error">{error}</Alert>}
    {message && <Alert type="success">{message}</Alert>}
    {grievance.possibleDuplicate && <Alert type="warning">
      This submission is linked to earlier grievance <Link className="table-id" to={`/grievances/${grievance.possibleDuplicate.id}`}>{grievance.possibleDuplicate.grievanceNumber}</Link>.
    </Alert>}
    <div className="detail-grid">
      <div className="detail-main">
        <section className="panel detail-panel">
          <div className="detail-title-row">
            <div><span className="eyebrow">CURRENT STATUS</span><div className="detail-status"><StatusBadge status={grievance.status}/><span className="level-pill">Level {grievance.currentLevel}</span></div></div>
            <div className="assigned-chip"><div className="avatar small">{grievance.assignedOfficer?.name?.slice(0, 1) || 'O'}</div><div><small>Assigned officer</small><b>{grievance.assignedOfficer?.name || 'Officer'}</b></div></div>
          </div>
          <div className="detail-description"><h3>Issue description</h3><p>{grievance.description}</p></div>
          <div className="detail-facts">
            <div><small>Category</small><b>{categoryLabels[grievance.category] || grievance.category}</b></div>
            <div><small>Project package</small><b>{grievance.package?.code || grievance.packageId}</b></div>
            <div><small>Claim amount</small><b>{money(grievance.amount)}</b></div>
            <div><small>Related reference</small><b>{grievance.relatedReference || '—'}</b></div>
          </div>
        </section>

        <section className="panel timeline-panel">
          <div className="section-heading"><div><h3>SLA & timeline</h3><p>All deadlines are calculated and displayed in IST.</p></div><CalendarClock size={20}/></div>
          <div className="deadline-grid">
            <div><small>Submitted</small><b>{dateTime(grievance.submittedAt)}</b></div>
            <div><small>Acknowledge by</small><b>{dateTime(grievance.acknowledgementDeadline)}</b></div>
            <div><small>Original resolution deadline</small><b>{dateTime(grievance.originalDeadline)}</b></div>
            <div className="current-deadline"><small>Current deadline</small><b>{dateTime(grievance.currentDeadline)}</b></div>
          </div>
          {grievance.pausedAt && <Alert type="warning">SLA clock is paused while awaiting contractor information.</Alert>}
        </section>

        <section className="panel notes-panel communication-panel">
          <div className="section-heading"><div><h3>Contractor information exchange</h3><p>Requests, responses and supporting documents</p></div><FileText size={19}/></div>
          {publicNotes.map(item => <article className="public-message" key={item.id}>
            <div className="public-message-meta">
              <b>{item.author?.name || 'Project officer'}</b>
              <span>{roleLabels[item.author?.role] || 'Contractor'} · {dateTime(item.createdAt)}</span>
            </div>
            <p>{item.body}</p>
          </article>)}
          <div className="attachment-list">{publicAttachments.map(item => <div className="attachment-item" key={item.id}>
            <span><b>{item.fileName}</b><small>{dateTime(item.createdAt)}</small></span>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => downloadAttachment(item)}>Download</button>
          </div>)}</div>
          {!publicNotes.length && !publicAttachments.length && <p className="muted">No contractor messages or documents yet.</p>}
        </section>

        {!contractor && <section className="panel notes-panel">
          <div className="section-heading"><div><h3>Internal notes and attachments</h3><p>Visible to assigned officers and administrators only</p></div><ShieldCheck size={19}/></div>
          {internalNotes.map(item => <div className="note-item" key={item.id}>
            <div className="note-avatar">{item.author?.name?.slice(0, 1) || 'O'}</div><div><p>{item.body}</p><small>{dateTime(item.createdAt)}</small></div>
          </div>)}
          <div className="attachment-list">{internalAttachments.map(item => <div className="attachment-item" key={item.id}>
            <span><b>{item.fileName}</b><small>{dateTime(item.createdAt)}</small></span>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => downloadAttachment(item)}>Download</button>
          </div>)}</div>
          {canManage && <>
            <form onSubmit={addNote} className="note-form"><textarea value={note} onChange={event => setNote(event.target.value)} required placeholder="Add an internal note..." rows="3"/><button className="btn btn-secondary" disabled={busy || !note.trim()}><Send size={15}/> Add internal note</button></form>
            <form onSubmit={uploadAttachment} className="attachment-form"><input type="file" onChange={event => setFile(event.target.files?.[0] || null)} required/><button className="btn btn-secondary" disabled={busy || !file}><Upload size={15}/> Upload internal attachment</button></form>
          </>}
        </section>}

        {!contractor && <section className="panel notes-panel">
          <div className="section-heading"><div><h3>Audit trail</h3><p>Recorded status, clock and administrative changes</p></div></div>
          <div className="audit-list">
            {(grievance.auditLogs || []).map(entry => {
              const Icon = auditIcon(entry.action);
              const resultingStatus = entry.newValue?.status;
              return <article className="audit-item" key={entry.id}>
                <div className="audit-marker"><Icon size={15}/></div>
                <div className="audit-card">
                  <div className="audit-header">
                    <div className="audit-heading">
                      <div className="audit-title-row">
                        <b>{auditLabel(entry.action)}</b>
                        {resultingStatus && <StatusBadge status={resultingStatus}/>}
                      </div>
                      <p>{auditSummary(entry, grievance.auditReferences)}</p>
                    </div>
                    <div className="audit-meta">
                      <span><UserRound size={13}/>{entry.user?.name || 'System'}{entry.user?.role ? ` · ${roleLabels[entry.user.role] || auditLabel(entry.user.role)}` : ''}</span>
                      <time>{dateTime(entry.createdAt)}</time>
                    </div>
                  </div>
                  <div className="audit-changes">
                    <AuditValueGroup title="Old value" value={entry.oldValue} references={grievance.auditReferences}/>
                    <AuditValueGroup title="New value" value={entry.newValue} references={grievance.auditReferences}/>
                  </div>
                </div>
              </article>;
            })}
          </div>
          {!grievance.auditLogs?.length && <p className="muted">No audit entries yet.</p>}
        </section>}
      </div>

      <aside className="detail-side">
        <section className="panel action-panel">
          <h3>Available actions</h3>
          <button type="button" className="btn btn-secondary btn-full acknowledgement-download" disabled={busy} onClick={downloadAcknowledgement}><Download size={15}/> Download acknowledgement PDF</button>
          {canManage && <><label>Update case status</label><div className="action-buttons">
            {(officerTransitions[grievance.status] || []).filter(status => status !== 'AWAITING_CONTRACTOR').map(status => <button key={status} className="action-option" disabled={busy} onClick={() => updateStatus(status)}>{status.replaceAll('_', ' ')}</button>)}
          </div></>}
          {canManage && (officerTransitions[grievance.status] || []).includes('AWAITING_CONTRACTOR') && <div className="request-info-form">
            <label htmlFor="request-message">Request additional information</label>
            <textarea id="request-message" value={requestMessage} onChange={event => setRequestMessage(event.target.value)} maxLength="5000" rows="3" placeholder="Explain what information or documents the contractor should provide..."/>
            <button type="button" className="btn btn-secondary btn-full" disabled={busy || !requestMessage.trim()} onClick={() => updateStatus('AWAITING_CONTRACTOR')}>Send request and pause SLA</button>
          </div>}
          {canContractorClose && <><p className="muted small-copy">The officer has marked this grievance as resolved.</p><fieldset className="satisfaction-rating">
            <legend>How satisfied are you with the resolution? (required)</legend>
            <div className="satisfaction-stars" role="radiogroup" aria-label="Satisfaction rating from 1 to 5">
              {[1, 2, 3, 4, 5].map(rating => <button key={rating} type="button" role="radio" aria-label={`${rating} out of 5`} aria-checked={satisfactionRating === rating} className={satisfactionRating >= rating ? 'selected' : ''} disabled={busy} onClick={() => setSatisfactionRating(rating)}><Star size={20} fill={satisfactionRating >= rating ? 'currentColor' : 'none'}/></button>)}
            </div>
            <small>{satisfactionRating ? `${satisfactionRating} out of 5` : 'Select a rating to close this grievance.'}</small>
          </fieldset><button className="btn btn-primary btn-full" disabled={busy || !satisfactionRating} onClick={() => updateStatus('CLOSED')}>Submit rating and close</button></>}
          {canContractorReopen && <button className="btn btn-secondary btn-full" disabled={busy} onClick={() => updateStatus('REOPENED')}>Reopen grievance</button>}
          {contractor && grievance.status === 'AWAITING_CONTRACTOR' && <form className="contractor-response-form" onSubmit={clockAction}>
            <label htmlFor="contractor-response">Your response</label>
            <textarea id="contractor-response" value={responseMessage} onChange={event => setResponseMessage(event.target.value)} maxLength="5000" rows="4" required placeholder="Provide the requested information..."/>
            <label htmlFor="response-files">Additional documents (optional)</label>
            <input id="response-files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.doc,.docx,.xls,.xlsx,.txt,.csv" onChange={chooseResponseFiles}/>
            <small>Up to 5 files, 10 MB each.</small>
            {responseFiles.length > 0 && <div className="selected-files">{responseFiles.map((item, index) =>
              <span key={`${item.name}-${index}`}><FileText size={13}/>{item.name}</span>
            )}</div>}
            <button className="btn btn-primary btn-full" disabled={busy || !responseMessage.trim()}><Play size={15}/> Submit response and resume SLA</button>
          </form>}
          {!canManage && !canContractorClose && !canContractorReopen && !(contractor && grievance.status === 'AWAITING_CONTRACTOR') && <p className="muted small-copy">No action is currently available for your role and this case status.</p>}
        </section>
        <section className="panel meta-panel">
          <h3>Record details</h3>
          <div><small>Created</small><b>{dateTime(grievance.createdAt)}</b></div>
          <div><small>Last updated</small><b>{dateTime(grievance.updatedAt)}</b></div>
          <div><small>Grievance ID</small><code>{grievance.id}</code></div>
          {grievance.satisfactionRating != null && <div><small>Contractor satisfaction</small><b>{grievance.satisfactionRating} / 5</b></div>}
        </section>
        <section className="privacy-note"><ShieldCheck size={17}/><span>Internal notes, audit entries and restricted attachments remain staff-only. Contractor requests, responses and shared documents are visible to the contractor and assigned officers.</span></section>
      </aside>
    </div>
  </>;
}
