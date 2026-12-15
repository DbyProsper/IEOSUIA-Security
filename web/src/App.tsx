import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BranchClient, ClientError, FIXTURES, normalizeDraft } from './branch-client.js';
import type { Branch } from './branch-client.js';

function errorMessage(error: unknown): string {
  return error instanceof ClientError ? error.message : 'The request could not be confirmed. Try again.';
}
export function App({ fixtureMode }: { fixtureMode: boolean }) {
  const client = useMemo(() => new BranchClient((url, init) => fetch(url, init),
    () => crypto.randomUUID()), []);
  const [identity, setIdentity] = useState<string>(FIXTURES[0].label);
  const [rows, setRows] = useState<readonly Branch[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listError, setListError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const epoch = useRef(0);
  const loadSequence = useRef(0);
  const errorFocus = useRef<HTMLDivElement>(null);
  const drafts = useRef(new Map<string, { code: string; name: string }>());
  const fixture = FIXTURES.find(value => value.label === identity)!;

  async function load() {
    if (!fixtureMode) return;
    const context = epoch.current;
    const sequence = ++loadSequence.current;
    setLoading(true); setRows(null); setListError('');
    try {
      const result = await client.list();
      if (context === epoch.current && sequence === loadSequence.current) setRows(result);
    } catch (error) {
      if (context === epoch.current && sequence === loadSequence.current &&
          !(error instanceof ClientError && error.code === 'STALE_RESPONSE')) {
        setListError(errorMessage(error));
      }
    } finally {
      if (context === epoch.current && sequence === loadSequence.current) setLoading(false);
    }
  }
  function select(label: string) {
    // Drafts and client keys remain context-bound even when an earlier POST is unresolved.
    drafts.current.set(identity, { code, name });
    const nextDraft = drafts.current.get(label);
    client.select(label); epoch.current++; loadSequence.current++;
    setIdentity(label); setRows(null); setLoading(false); setSaving(false);
    setListError(''); setFormError('');
    setNotice('Context changed. An unfinished create may still complete. Return to its original identity and unchanged code/name to retry. Keep this page open until uncertain requests are resolved.');
    setCode(nextDraft?.code ?? ''); setName(nextDraft?.name ?? '');
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fixtureMode || saving) return;
    const context = epoch.current;
    setFormError(''); setNotice('');
    try { normalizeDraft({ code, name }); }
    catch (error) { setFormError(errorMessage(error)); queueMicrotask(() => errorFocus.current?.focus()); return; }
    setSaving(true);
    try {
      const branch = await client.create({ code, name });
      if (context !== epoch.current) return;
      setNotice('Branch ' + branch.code + ' confirmed. ID ' + branch.id + '.');
      await load();
    } catch (error) {
      if (context === epoch.current && !(error instanceof ClientError && error.code === 'STALE_RESPONSE')) {
        setFormError(errorMessage(error));
        queueMicrotask(() => errorFocus.current?.focus());
      }
    } finally { if (context === epoch.current) setSaving(false); }
  }
  return <div className="workspace">
    <a className="skip-link" href="#main">Skip to branches</a>
    <aside className="sidebar" aria-label="Workspace navigation">
      <a className="brand" href="#main" aria-label="IEOSUIA Security branches"><span className="brand-mark" aria-hidden="true">S</span>
        <span>IEOSUIA <strong>Security</strong></span></a>
      <p className="nav-caption">WORKSPACE</p>
      <a className="brand" href="/operations/index.html" style={{ fontSize: 13, marginBottom: 14 }}>Operations overview</a>
      <a className="nav-active" href="#main" aria-current="page"><span aria-hidden="true">▦</span> Branches</a>
      <div className="sidebar-note"><span className="status-dot" aria-hidden="true"></span> Local foundation
        <p>Active branches only. Live identity integration is pending.</p></div>
      <p className="sidebar-footer">IEOSUIA Security</p>
    </aside>
    <div className="content">
      <header className="topbar"><span className="breadcrumb">Workspace <span aria-hidden="true">/</span> <strong>Branches</strong></span>
        <span className="environment"><span className="status-dot" aria-hidden="true"></span> DEVELOPMENT</span></header>
      <main id="main" tabIndex={-1}>
        <section className="heading-row"><div><p className="eyebrow">ORGANIZATION WORKSPACE</p><h1>Branches</h1>
          <p className="subtitle">A clear view of the active branches you can access.</p></div>
          <a className="button button-primary" href="#create-branch">+ Create branch</a></section>
        <section className="development-notice" aria-labelledby="development-title">
          <span className="notice-icon" aria-hidden="true">i</span><div><h2 id="development-title">Development workspace</h2>
          <p>Fictitious identities and organizations only. Same-origin API hosting is still an acceptance gate.
            No real sign-in, customer data or deployment is enabled.</p>
          {!fixtureMode && <p className="locked-message">Requests are disabled outside loopback development mode.</p>}</div>
        </section>
        <section className="context-card card" aria-labelledby="context-title">
          <div><h2 id="context-title">Selected context</h2><p>Server-side grants decide every request.</p></div>
          <div className="context-selector"><label htmlFor="identity">Fictitious identity</label>
            <select id="identity" value={identity} onChange={e => select(e.target.value)} disabled={!fixtureMode}>
              {FIXTURES.map(value => <option key={value.label} value={value.label}>{value.title}</option>)}
            </select>
            <span className="context-meta">Organization {fixture.organizationId} · {fixture.label}</span></div>
        </section>
        <div className="branch-grid">
          <section className="card branch-list" aria-labelledby="list-title" aria-busy={loading}>
            <div className="card-heading"><div><h2 id="list-title">Active branches</h2>
              <p>{rows ? rows.length + ' returned for this request' : 'Fetch the current server-authorized list'}</p></div>
              <button className="button button-secondary" type="button" onClick={() => void load()}
                disabled={!fixtureMode || loading}>{loading ? 'Loading…' : 'Refresh'}</button></div>
            <div className="list-body">
              {loading && <div className="empty-state" role="status"><span className="spinner" aria-hidden="true"></span><h3>Loading branches</h3><p>Checking the current organization scope.</p></div>}
              {!loading && listError && <div className="error-state" role="alert"><h3>Branches could not be loaded</h3><p>{listError}</p><p>Previously loaded results have been cleared.</p></div>}
              {!loading && !listError && rows === null && <div className="empty-state"><span className="empty-icon" aria-hidden="true">▦</span><h3>Your branch workspace</h3><p>Refresh to load active branches for the selected fictitious identity.</p></div>}
              {!loading && !listError && rows?.length === 0 && <div className="empty-state"><span className="empty-icon" aria-hidden="true">+</span><h3>No active branches returned</h3><p>The server returned an empty list for this identity.</p></div>}
              {!loading && !listError && rows !== null && rows.length > 0 && <div className="table-scroll"><table>
                <caption className="sr-only">Active branches for organization {fixture.organizationId}</caption>
                <thead><tr><th scope="col">Branch</th><th scope="col">Code</th><th scope="col">Status</th><th scope="col">Version</th></tr></thead>
                <tbody>{rows.map(row => <tr key={row.id}><td><strong>{row.name}</strong><span className="row-id">ID {row.id}</span></td>
                  <td><code>{row.code}</code></td><td><span className="badge">Active</span></td><td>{row.version}</td></tr>)}</tbody>
              </table></div>}
            </div>
            <p className="card-footnote">Only server-returned active branches are shown. No rename, delete or history actions.</p>
          </section>
          <section className="card create-card" id="create-branch" aria-labelledby="create-title">
            <div className="card-heading"><div><h2 id="create-title">Create a branch</h2><p>Add an active branch to this organization.</p></div></div>
            <form onSubmit={event => void create(event)} aria-busy={saving}>
              <div className="field"><label htmlFor="branch-code">Branch code</label>
                <input id="branch-code" name="code" autoComplete="off" value={code} required maxLength={64}
                  disabled={!fixtureMode || saving} aria-describedby="code-help" onChange={e => { setCode(e.target.value); setFormError(''); setNotice(''); }} />
                <p id="code-help">1–32 letters, numbers, underscores or hyphens. Saved in uppercase; unique in this organization.</p></div>
              <div className="field"><label htmlFor="branch-name">Branch name</label>
                <input id="branch-name" name="name" autoComplete="off" value={name} required
                  disabled={!fixtureMode || saving} aria-describedby="name-help" onChange={e => { setName(e.target.value); setFormError(''); setNotice(''); }} />
                <p id="name-help">1–160 Unicode characters after trimming.</p></div>
              {formError && <div className="form-error" ref={errorFocus} role="alert" tabIndex={-1}>{formError}</div>}
              <p className="save-notice" role="status">{notice}</p>
              <button className="button button-primary submit" type="submit" disabled={!fixtureMode || saving}>{saving ? 'Confirming…' : 'Create branch'}</button>
              <p className="retry-help">If a response is uncertain, retry the same code and name. The same in-memory submission key is reused even after switching away and back. A changed canonical intent gets a different key. Keep this page open until uncertain requests are resolved; reloading loses recovery state.</p>
            </form>
          </section>
        </div>
        <footer className="page-footer"><span>IEOSUIA Security · Branch foundation</span><span>Development only</span></footer>
      </main>
    </div>
  </div>;
}
