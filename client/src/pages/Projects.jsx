import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import { centsToInput, formatDate, formatMoney } from '../format.js';

const STATUSES = ['planning', 'in_progress', 'development', 'on_hold', 'completed', 'cancelled'];
const STATUS_LABELS = {
  planning: 'In planning',
  in_progress: 'In progress',
  development: 'In development',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const EMPTY_FORM = {
  name: '',
  clientName: '',
  description: '',
  status: 'planning',
  expectedStartDate: '',
  expectedEndDate: '',
  expectedBudget: '',
  notes: '',
};

export default function Projects() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  function load() {
    setLoading(true);
    api.get('/projects').then((result) => {
      setProjects(result);
      setError('');
    }).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function openCreate() { setForm(EMPTY_FORM); setFormError(''); setModal({ mode: 'create' }); }
  function openEdit(project) {
    setForm({
      name: project.name,
      clientName: project.client_name || '',
      description: project.description || '',
      status: project.status,
      expectedStartDate: project.expected_start_date || '',
      expectedEndDate: project.expected_end_date || '',
      expectedBudget: centsToInput(project.expected_budget_cents),
      notes: project.notes || '',
    });
    setFormError('');
    setModal({ mode: 'edit', project });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!form.name.trim()) { setFormError('Project name is required.'); return; }
    if (form.expectedStartDate && form.expectedEndDate && form.expectedStartDate > form.expectedEndDate) {
      setFormError('Expected start date must be before the end date.');
      return;
    }
    const payload = {
      name: form.name.trim(),
      clientName: form.clientName,
      description: form.description,
      status: form.status,
      expectedStartDate: form.expectedStartDate || null,
      expectedEndDate: form.expectedEndDate || null,
      expectedBudgetCents: Math.round(Number(form.expectedBudget || 0) * 100),
      notes: form.notes,
    };
    try {
      setSaving(true);
      if (modal.mode === 'edit') await api.put(`/projects/${modal.project.id}`, payload);
      else await api.post('/projects', payload);
      setModal(null);
      load();
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await api.delete(`/projects/${deleting.id}`);
      setDeleting(null);
      load();
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Proposed projects</h2>
          <p className="page-subtitle">Track work you expect to develop and its current status.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}><Icon name="plus" size={16} />Add project</button>
      </div>

      {error ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{error}</span></div> : null}

      <section className="card">
        {loading && !projects.length ? <div className="loading-block"><span className="spinner" />Loading projects...</div> : projects.length ? (
          <div className="table-wrap"><table className="table"><thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Start</th><th>Expected end</th><th className="align-right">Budget</th><th className="align-right">Actions</th></tr></thead><tbody>
            {projects.map((project) => <tr key={project.id}>
              <td><div className="cell-main">{project.name}</div>{project.description ? <div className="cell-sub">{project.description}</div> : null}</td>
              <td>{project.client_name || '-'}</td>
              <td><span className={`badge status-${project.status}`}>{STATUS_LABELS[project.status] || project.status}</span></td>
              <td>{project.expected_start_date ? formatDate(project.expected_start_date) : '-'}</td>
              <td>{project.expected_end_date ? formatDate(project.expected_end_date) : '-'}</td>
              <td className="align-right">{formatMoney(project.expected_budget_cents, currency)}</td>
              <td><div className="row-actions"><button type="button" className="icon-btn" title="Edit" onClick={() => openEdit(project)}><Icon name="edit" size={16} /></button><button type="button" className="icon-btn danger" title="Delete" onClick={() => { setDeleteError(''); setDeleting(project); }}><Icon name="trash" size={16} /></button></div></td>
            </tr>)}
          </tbody></table></div>
        ) : <div className="empty-state"><span className="empty-icon"><Icon name="projects" size={28} /></span><h3>No proposed projects</h3><p>Add a project and select whether it is planned, in progress or in development.</p><button type="button" className="btn btn-primary" onClick={openCreate}><Icon name="plus" size={16} />Add project</button></div>}
      </section>

      {modal ? (
        <Modal title={modal.mode === 'edit' ? 'Edit project' : 'New proposed project'} onClose={() => setModal(null)} size="lg" footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
          <button type="submit" form="project-form" className="btn btn-primary" disabled={saving}>{saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}{modal.mode === 'edit' ? 'Save changes' : 'Add project'}</button>
        </>}>
          <form id="project-form" className="form" onSubmit={handleSubmit}>
            {formError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{formError}</span></div> : null}
            <div className="form-grid">
              <label className="field"><span>Project name</span><input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={160} autoFocus /></label>
              <label className="field"><span>Client name</span><input value={form.clientName} onChange={(e) => set('clientName', e.target.value)} maxLength={160} /></label>
              <label className="field"><span>Status</span><select value={form.status} onChange={(e) => set('status', e.target.value)}>{STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}</select></label>
              <label className="field"><span>Expected budget ({currency})</span><input type="number" min="0" step="0.01" value={form.expectedBudget} onChange={(e) => set('expectedBudget', e.target.value)} /></label>
              <label className="field"><span>Expected start date</span><input type="date" value={form.expectedStartDate} onChange={(e) => set('expectedStartDate', e.target.value)} /></label>
              <label className="field"><span>Expected end date</span><input type="date" value={form.expectedEndDate} onChange={(e) => set('expectedEndDate', e.target.value)} /></label>
              <label className="field field-full"><span>Description</span><textarea rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} /></label>
              <label className="field field-full"><span>Notes</span><textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} /></label>
            </div>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal title="Delete project?" size="sm" onClose={() => setDeleting(null)} footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)} disabled={deleteBusy}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={deleteBusy}>Delete</button>
        </>}>
          <p className="confirm-text">Delete <strong>{deleting.name}</strong>? This cannot be undone.</p>
          {deleteError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{deleteError}</span></div> : null}
        </Modal>
      ) : null}
    </div>
  );
}
