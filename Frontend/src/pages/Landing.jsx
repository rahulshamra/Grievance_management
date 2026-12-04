import { ArrowRight, CheckCircle2, Clock3, FileText, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

const steps = [
  {
    number: '01',
    title: 'Submit a grievance',
    text: 'Describe the issue, select the project package, and attach supporting documents.'
  },
  {
    number: '02',
    title: 'Track every deadline',
    text: 'Follow acknowledgements, officer updates, and working-day resolution targets.'
  },
  {
    number: '03',
    title: 'Reach a resolution',
    text: 'Keep responses and decisions together in a clear, auditable case history.'
  }
];

export default function Landing() {
  return <main className="landing-page" id="top">
    <header className="landing-nav">
      <Link to="/" className="landing-brand"><span className="brand-mark"><ShieldCheck size={21}/></span><b>ResolveDesk</b></Link>
      <nav aria-label="Main navigation">
        <a href="#process">How it works</a>
        <a href="#platform">The platform</a>
      </nav>
      <Link to="/login" className="btn btn-primary">Sign in <ArrowRight size={16}/></Link>
    </header>

    <section className="landing-hero">
      <div className="landing-hero-copy">
        <div className="landing-eyebrow"><span/> CONTRACTOR GRIEVANCE REDRESSAL</div>
        <h1>Every project concern deserves <em>a clear resolution.</em></h1>
        <p>One place to raise, track, and resolve contractor grievances with transparent ownership and time-bound action.</p>
        <div className="landing-actions">
          <Link to="/login" className="btn btn-primary">Access your workspace <ArrowRight size={16}/></Link>
          <a href="#process" className="landing-text-link">Explore the process <span>↓</span></a>
        </div>
        <div className="landing-trust"><CheckCircle2 size={16}/> Accountable updates from submission through closure</div>
      </div>
      <div className="landing-preview" aria-label="Illustration of grievance tracking">
        <div className="preview-top"><span><i/> CASE TRACKING</span><b>GRV-2026-0142</b></div>
        <div className="preview-case"><small>PAYMENT DELAY</small><h2>Running bill awaiting review</h2><p>Package PKG-001 · Submitted today</p></div>
        <div className="preview-progress"><span/><span/><span/></div>
        <div className="preview-stage"><div><CheckCircle2 size={17}/><span><b>Submitted</b><small>Case registered</small></span></div><div><Clock3 size={17}/><span><b>Under review</b><small>Deadline tracked in working days</small></span></div></div>
        <div className="preview-deadline"><Clock3 size={16}/><span>Next action deadline</span><b>Visible in your workspace</b></div>
      </div>
    </section>

    <section className="landing-process" id="process">
      <div className="landing-section-heading">
        <div className="eyebrow">A SIMPLE, VISIBLE PROCESS</div>
        <h2>From concern to closure, without losing the thread.</h2>
        <p>Every case has a clear path, assigned ownership, and a record of what happened next.</p>
      </div>
      <div className="landing-step-grid">
        {steps.map(step => <article className="landing-step" key={step.number}>
          <span>{step.number}</span>
          <h3>{step.title}</h3>
          <p>{step.text}</p>
        </article>)}
      </div>
    </section>

    <section className="landing-platform" id="platform">
      <div className="landing-platform-copy">
        <div className="eyebrow">BUILT FOR ACCOUNTABILITY</div>
        <h2>Clear timelines. Secure communication. Reliable history.</h2>
        <p>ResolveDesk brings case tracking and escalation into a shared, role-based workspace for contractors, officers, and administrators.</p>
        <ul>
          <li><Clock3 size={17}/> Working-day SLAs and automatic escalation</li>
          <li><FileText size={17}/> Attachments, responses, and a complete audit trail</li>
          <li><ShieldCheck size={17}/> Company-based access and private officer notes</li>
        </ul>
      </div>
      <div className="landing-cta">
        <div className="section-icon"><ShieldCheck size={21}/></div>
        <h3>Ready to continue?</h3>
        <p>Sign in to submit a grievance or continue managing your assigned cases.</p>
        <Link to="/login" className="btn btn-primary">Sign in to ResolveDesk <ArrowRight size={16}/></Link>
      </div>
    </section>

    <footer className="landing-footer">
      <Link to="/" className="landing-brand"><span className="brand-mark"><ShieldCheck size={18}/></span><b>ResolveDesk</b></Link>
      <span>Built for accountability. Designed for progress.</span>
      <Link to="/login">Sign in</Link>
    </footer>
  </main>;
}
