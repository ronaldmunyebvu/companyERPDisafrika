import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import { centsToInput, formatMoney } from '../format.js';

const BILLING_LABELS = {
  initial: 'Initial fee only',
  monthly: 'Monthly subscription',
  initial_monthly: 'Initial fee + monthly subscription',
};

const EMPTY_FORM = {
  name: '',
  description: '',
  billingType: 'monthly',
  initialAmount: '',
  monthlyAmount: '',
  active: true,
};

export default function Services() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [services, setServices] = useState([]);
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
    api.get('/services').then((result) => {
      setServices(result);
      setError('');
    }).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError('');
    setModal({ mode: 'create' });
  }

  function openEdit(service) {
    setForm({
      name: service.name,
      description: service.description || '',
      billingType: service.billing_type,
      initialAmount: centsToInput(service.initial_amount_cents),
      monthlyAmount: centsToInput(service.monthly_amount_cents),
      active: service.active,
    });
    setFormError('');
    setModal({ mode: 'edit', service });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    const initialAmount = form.billingType === 'monthly' ? 0 : Number(form.initialAmount || 0);
    const monthlyAmount = form.billingType === 'initial' ? 0 : Number(form.monthlyAmount || 0);
    if (!form.name.trim()) { setFormError('Service name is required.'); return; }
    if (form.billingType === 'initial' && initialAmount <= 0) { setFormError('Enter the initial fee.'); return; }
    if (form.billingType === 'monthly' && monthlyAmount <= 0) { setFormError('Enter the monthly subscription amount.'); return; }
    if (form.billingType === 'initial_monthly' && (initialAmount <= 0 || monthlyAmount <= 0)) {
      setFormError('Enter both the initial fee and monthly subscription amount.');
      return;
    }
    const payload = {
      name: form.name.trim(),
      description: form.description,
      billingType: form.billingType,
      initialAmountCents: Math.round(initialAmount * 100),
      monthlyAmountCents: Math.round(monthlyAmount * 100),
      active: form.active,
    };
    try {
      setSaving(true);
      if (modal.mode === 'edit') await api.put(`/services/${modal.service.id}`, payload);
      else await api.post('/services', payload);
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
      await api.delete(`/services/${deleting.id}`);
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
          <h2>Services</h2>
          <p className="page-subtitle">Define what you offer and how clients pay for it.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Icon name="plus" size={16} /> Add service
        </button>
      </div>

      {error ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{error}</span></div> : null}

      <section className="card">
        {loading && !services.length ? (
          <div className="loading-block"><span className="spinner" />Loading services...</div>
        ) : services.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Billing</th>
                  <th className="align-right">Initial fee</th>
                  <th className="align-right">Monthly</th>
                  <th className="align-right">Clients</th>
                  <th>Status</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((service) => (
                  <tr key={service.id}>
                    <td>
                      <div className="cell-main">{service.name}</div>
                      {service.description ? <div className="cell-sub">{service.description}</div> : null}
                    </td>
                    <td>{BILLING_LABELS[service.billing_type] || service.billing_type}</td>
                    <td className="align-right">{formatMoney(service.initial_amount_cents, currency)}</td>
                    <td className="align-right">{formatMoney(service.monthly_amount_cents, currency)}</td>
                    <td className="align-right">{service.client_count}</td>
                    <td><span className={`badge ${service.active ? 'income' : 'expense'}`}>{service.active ? 'Active' : 'Inactive'}</span></td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="icon-btn" title="Edit" onClick={() => openEdit(service)}><Icon name="edit" size={16} /></button>
                        <button type="button" className="icon-btn danger" title="Delete" onClick={() => { setDeleteError(''); setDeleting(service); }}><Icon name="trash" size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="services" size={28} /></span>
            <h3>No services yet</h3>
            <p>Add a service to start assigning it to clients.</p>
            <button type="button" className="btn btn-primary" onClick={openCreate}><Icon name="plus" size={16} />Add service</button>
          </div>
        )}
      </section>

      {modal ? (
        <Modal
          title={modal.mode === 'edit' ? 'Edit service' : 'New service'}
          subtitle="Choose whether clients pay an initial fee, a monthly subscription, or both."
          onClose={() => setModal(null)}
          size="lg"
          footer={<>
            <button type="button" className="btn btn-ghost" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
            <button type="submit" form="service-form" className="btn btn-primary" disabled={saving}>
              {saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}
              {modal.mode === 'edit' ? 'Save changes' : 'Add service'}
            </button>
          </>}
        >
          <form id="service-form" className="form" onSubmit={handleSubmit}>
            {formError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{formError}</span></div> : null}
            <div className="form-grid">
              <label className="field field-full"><span>Service name</span><input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} placeholder="e.g. Website maintenance" autoFocus /></label>
              <label className="field field-full"><span>Description</span><textarea rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={1000} /></label>
              <label className="field field-full">
                <span>How clients pay</span>
                <select value={form.billingType} onChange={(e) => set('billingType', e.target.value)}>
                  <option value="monthly">Monthly subscription only</option>
                  <option value="initial">Initial fee only</option>
                  <option value="initial_monthly">Initial fee + monthly subscription</option>
                </select>
              </label>
              {form.billingType !== 'monthly' ? (
                <label className="field"><span>Initial fee ({currency})</span><input type="number" min="0" step="0.01" value={form.initialAmount} onChange={(e) => set('initialAmount', e.target.value)} /></label>
              ) : null}
              {form.billingType !== 'initial' ? (
                <label className="field"><span>Monthly subscription ({currency})</span><input type="number" min="0" step="0.01" value={form.monthlyAmount} onChange={(e) => set('monthlyAmount', e.target.value)} /></label>
              ) : null}
              <label className="field field-full"><span>Status</span>
                <select value={form.active ? 'active' : 'inactive'} onChange={(e) => set('active', e.target.value === 'active')}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal title="Delete service?" size="sm" onClose={() => setDeleting(null)} footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)} disabled={deleteBusy}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={deleteBusy}>Delete</button>
        </>}>
          <p className="confirm-text">Delete <strong>{deleting.name}</strong>? Services already assigned to clients cannot be deleted.</p>
          {deleteError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{deleteError}</span></div> : null}
        </Modal>
      ) : null}
    </div>
  );
}
