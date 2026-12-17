import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import { centsToInput, formatDate, formatMoney, todayISO } from '../format.js';

const BILLING_LABELS = {
  initial: 'Initial fee only',
  monthly: 'Monthly subscription',
  initial_monthly: 'Initial fee + monthly subscription',
};

const EMPTY_ASSIGNMENT = {
  serviceId: '',
  billingType: 'monthly',
  initialAmount: '',
  monthlyAmount: '',
  startDate: todayISO(),
  monthlyPaymentDate: todayISO(),
  initialPaid: false,
  notes: '',
};

export default function Clients() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [clients, setClients] = useState([]);
  const [services, setServices] = useState([]);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: '', companyName: '', email: '', phone: '', address: '', notes: '', services: [EMPTY_ASSIGNMENT] });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [assignmentModal, setAssignmentModal] = useState(null);
  const [assignment, setAssignment] = useState(EMPTY_ASSIGNMENT);
  const [paymentModal, setPaymentModal] = useState(null);
  const [payment, setPayment] = useState({ paymentType: 'monthly', amount: '', paidOn: todayISO(), method: '', reference: '', notes: '' });
  const [actionError, setActionError] = useState('');

  function load() {
    setLoading(true);
    Promise.all([api.get('/clients'), api.get('/services')])
      .then(([clientRows, serviceRows]) => {
        setClients(clientRows);
        setServices(serviceRows.filter((service) => service.active));
        setError('');
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }

  function loadDetail(id) {
    api.get(`/clients/${id}`).then(setDetail).catch((requestError) => setError(requestError.message));
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setForm({ name: '', companyName: '', email: '', phone: '', address: '', notes: '', services: [{ ...EMPTY_ASSIGNMENT }] });
    setFormError('');
    setModal({ mode: 'create' });
  }

  function serviceDefaults(serviceId) {
    const service = services.find((item) => String(item.id) === String(serviceId));
    return {
      billingType: service?.billing_type || 'monthly',
      initialAmount: service ? centsToInput(service.initial_amount_cents) : '',
      monthlyAmount: service ? centsToInput(service.monthly_amount_cents) : '',
    };
  }

  function buildAssignmentPayload(assignmentRow) {
    const service = services.find((item) => String(item.id) === String(assignmentRow.serviceId));
    if (!service) throw new Error('Choose a service for the client.');
    const initialAmount = Number(assignmentRow.initialAmount || 0);
    const monthlyAmount = Number(assignmentRow.monthlyAmount || 0);
    if (!assignmentRow.startDate || !assignmentRow.monthlyPaymentDate) throw new Error('Choose start and monthly payment dates.');
    if (['initial', 'initial_monthly'].includes(assignmentRow.billingType) && initialAmount <= 0) throw new Error('Initial fee must be greater than zero.');
    if (['monthly', 'initial_monthly'].includes(assignmentRow.billingType) && monthlyAmount <= 0) throw new Error('Monthly subscription must be greater than zero.');
    void service;
    return {
      serviceId: Number(assignmentRow.serviceId),
      billingType: assignmentRow.billingType,
      initialAmountCents: Math.round(initialAmount * 100),
      monthlyAmountCents: Math.round(monthlyAmount * 100),
      initialPaid: ['initial', 'initial_monthly'].includes(assignmentRow.billingType) ? assignmentRow.initialPaid : false,
      startDate: assignmentRow.startDate,
      monthlyPaymentDate: assignmentRow.monthlyPaymentDate,
      notes: assignmentRow.notes,
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!form.name.trim()) { setFormError('Client name is required.'); return; }
    try {
      const selected = form.services.filter((row) => row.serviceId).map(buildAssignmentPayload);
      if (!selected.length) throw new Error('Choose at least one service for the client.');
      setSaving(true);
      await api.post('/clients', {
        name: form.name,
        companyName: form.companyName,
        email: form.email,
        phone: form.phone,
        address: form.address,
        notes: form.notes,
        services: selected,
      });
      setModal(null);
      load();
    } catch (requestError) {
      setFormError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function openAssignment(item) {
    setAssignment({ ...EMPTY_ASSIGNMENT, serviceId: String(item.service_id) });
    setActionError('');
    setAssignmentModal(item);
  }

  async function saveAssignment(event) {
    event.preventDefault();
    setActionError('');
    try {
      const payload = buildAssignmentPayload(assignment);
      setSaving(true);
      await api.put(`/clients/${assignmentModal.client_id}/services/${assignmentModal.id}`, payload);
      setAssignmentModal(null);
      loadDetail(assignmentModal.client_id);
      load();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function openPayment(clientService) {
    const isInitial = clientService.billing_type !== 'monthly' && !clientService.initial_paid;
    setPayment({
      paymentType: isInitial ? 'initial' : 'monthly',
      amount: centsToInput(isInitial ? clientService.initial_amount_cents : clientService.monthly_amount_cents),
      paidOn: todayISO(),
      method: '',
      reference: '',
      notes: '',
    });
    setActionError('');
    setPaymentModal(clientService);
  }

  async function savePayment(event) {
    event.preventDefault();
    setActionError('');
    if (Number(payment.amount || 0) <= 0) { setActionError('Enter an amount greater than zero.'); return; }
    try {
      setSaving(true);
      await api.post(`/clients/${paymentModal.client_id}/services/${paymentModal.id}/payments`, {
        paymentType: payment.paymentType,
        amountCents: Math.round(Number(payment.amount) * 100),
        paidOn: payment.paidOn,
        method: payment.method,
        reference: payment.reference,
        notes: payment.notes,
      });
      setPaymentModal(null);
      loadDetail(paymentModal.client_id);
      load();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const updateAssignment = (index, field, value) => setForm((current) => ({
    ...current,
    services: current.services.map((row, i) => {
      if (i !== index) return row;
      if (field === 'serviceId') return { ...row, serviceId: value, ...serviceDefaults(value) };
      return { ...row, [field]: value };
    }),
  }));

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Clients</h2>
          <p className="page-subtitle">Capture clients and assign the services you offer them.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}><Icon name="plus" size={16} />Add client</button>
      </div>

      {error ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{error}</span></div> : null}

      <section className="card">
        {loading && !clients.length ? (
          <div className="loading-block"><span className="spinner" />Loading clients...</div>
        ) : clients.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Contact</th>
                  <th className="align-right">Services</th>
                  <th className="align-right">Monthly total</th>
                  <th className="align-right">Unpaid initial fees</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <div className="cell-main">{client.name}</div>
                      {client.company_name ? <div className="cell-sub">{client.company_name}</div> : null}
                    </td>
                    <td><div className="cell-sub">{client.email || '-'}</div><div className="cell-sub">{client.phone || ''}</div></td>
                    <td className="align-right">{client.service_count}</td>
                    <td className="align-right">{formatMoney(client.monthly_total_cents, currency)}</td>
                    <td className="align-right">{formatMoney(client.balance_cents, currency)}</td>
                    <td><div className="row-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => loadDetail(client.id)}>View</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="clients" size={28} /></span>
            <h3>No clients yet</h3>
            <p>Add a client and select the services they receive.</p>
            <button type="button" className="btn btn-primary" onClick={openCreate}><Icon name="plus" size={16} />Add client</button>
          </div>
        )}
      </section>

      {modal ? (
        <Modal title="New client" subtitle="Select one or more services from your service list." onClose={() => setModal(null)} size="lg" footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
          <button type="submit" form="client-form" className="btn btn-primary" disabled={saving}>{saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}Add client</button>
        </>}>
          <form id="client-form" className="form" onSubmit={handleSubmit}>
            {formError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{formError}</span></div> : null}
            <div className="form-grid">
              <label className="field"><span>Client name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} autoFocus /></label>
              <label className="field"><span>Company name</span><input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} maxLength={160} /></label>
              <label className="field"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              <label className="field"><span>Phone</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
              <label className="field field-full"><span>Address</span><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={300} /></label>
            </div>
            <div className="form-section">
              <div className="form-section-head"><h3>Services</h3><button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ ...form, services: [...form.services, { ...EMPTY_ASSIGNMENT }] })}><Icon name="plus" size={14} />Add another</button></div>
              {form.services.map((row, index) => (
                <div className="form-grid" key={index}>
                  <label className="field field-full"><span>Service</span><select value={row.serviceId} onChange={(e) => updateAssignment(index, 'serviceId', e.target.value)}><option value="">Choose a service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name} ({BILLING_LABELS[service.billing_type] || service.billing_type})</option>)}</select></label>
                  <label className="field"><span>Billing type</span><select value={row.billingType} onChange={(e) => updateAssignment(index, 'billingType', e.target.value)}><option value="monthly">Monthly subscription</option><option value="initial">Initial fee only</option><option value="initial_monthly">Initial fee + monthly subscription</option></select></label>
                  <label className="field"><span>Start date</span><input type="date" value={row.startDate} onChange={(e) => updateAssignment(index, 'startDate', e.target.value)} /></label>
                  {['initial', 'initial_monthly'].includes(row.billingType) ? <label className="field"><span>Initial fee ({currency})</span><input type="number" min="0" step="0.01" value={row.initialAmount} onChange={(e) => updateAssignment(index, 'initialAmount', e.target.value)} /></label> : null}
                  {['monthly', 'initial_monthly'].includes(row.billingType) ? <label className="field"><span>Monthly amount ({currency})</span><input type="number" min="0" step="0.01" value={row.monthlyAmount} onChange={(e) => updateAssignment(index, 'monthlyAmount', e.target.value)} /></label> : null}
                  <label className="field"><span>Monthly payment date</span><input type="date" value={row.monthlyPaymentDate} onChange={(e) => updateAssignment(index, 'monthlyPaymentDate', e.target.value)} /></label>
                  {['initial', 'initial_monthly'].includes(row.billingType) ? <label className="field"><span>Initial fee status</span><select value={row.initialPaid ? 'paid' : 'unpaid'} onChange={(e) => updateAssignment(index, 'initialPaid', e.target.value === 'paid')}><option value="unpaid">Unpaid</option><option value="paid">Paid</option></select></label> : null}
                  {form.services.length > 1 ? <button type="button" className="btn btn-link" onClick={() => setForm({ ...form, services: form.services.filter((_, i) => i !== index) })}>Remove service</button> : null}
                </div>
              ))}
            </div>
          </form>
        </Modal>
      ) : null}

      {detail ? (
        <Modal title={detail.name} subtitle={detail.company_name || 'Client services and payments'} onClose={() => { setDetail(null); }} size="lg" footer={<button type="button" className="btn btn-ghost" onClick={() => setDetail(null)}>Close</button>}>
          {actionError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{actionError}</span></div> : null}
          <div className="form-section"><h3>Services</h3>
            {detail.services?.length ? detail.services.map((item) => (
              <div className="client-service-row" key={item.id}>
                <div><strong>{item.service_name}</strong><div className="cell-sub">{BILLING_LABELS[item.billing_type] || item.billing_type} · monthly {formatMoney(item.monthly_amount_cents, currency)} · paid {formatMoney(item.paid_total_cents, currency)}</div></div>
                <div className="toolbar-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => openAssignment(item)}>Edit</button><button type="button" className="btn btn-primary btn-sm" onClick={() => openPayment(item)}>Record payment</button></div>
              </div>
            )) : <p className="muted">No services assigned.</p>}
          </div>
          <div className="form-section"><h3>Payment history</h3>
            {detail.payments?.length ? <div className="table-wrap"><table className="table compact"><thead><tr><th>Date</th><th>Service</th><th>Type</th><th className="align-right">Amount</th></tr></thead><tbody>{detail.payments.map((item) => <tr key={item.id}><td>{formatDate(item.paid_on)}</td><td>{item.service_name}</td><td>{item.payment_type}</td><td className="align-right amount income">{formatMoney(item.amount_cents, currency)}</td></tr>)}</tbody></table></div> : <p className="muted">No payments recorded yet.</p>}
          </div>
        </Modal>
      ) : null}

      {assignmentModal ? (
        <Modal title="Edit client service" onClose={() => setAssignmentModal(null)} size="lg" footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setAssignmentModal(null)} disabled={saving}>Cancel</button>
          <button type="submit" form="assignment-form" className="btn btn-primary" disabled={saving}>Save</button>
        </>}>
          <form id="assignment-form" className="form" onSubmit={saveAssignment}>
            {actionError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{actionError}</span></div> : null}
            <div className="form-grid">
              <label className="field field-full"><span>Service</span><select value={assignment.serviceId} onChange={(e) => { const defaults = serviceDefaults(e.target.value); setAssignment({ ...assignment, serviceId: e.target.value, ...defaults }); }}>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
              <label className="field"><span>Billing type</span><select value={assignment.billingType} onChange={(e) => setAssignment({ ...assignment, billingType: e.target.value })}><option value="monthly">Monthly subscription</option><option value="initial">Initial fee only</option><option value="initial_monthly">Initial fee + monthly subscription</option></select></label>
              <label className="field"><span>Start date</span><input type="date" value={assignment.startDate} onChange={(e) => setAssignment({ ...assignment, startDate: e.target.value })} /></label>
              <label className="field"><span>Initial fee ({currency})</span><input type="number" min="0" step="0.01" value={assignment.initialAmount} onChange={(e) => setAssignment({ ...assignment, initialAmount: e.target.value })} /></label>
              <label className="field"><span>Monthly amount ({currency})</span><input type="number" min="0" step="0.01" value={assignment.monthlyAmount} onChange={(e) => setAssignment({ ...assignment, monthlyAmount: e.target.value })} /></label>
              <label className="field"><span>Monthly payment date</span><input type="date" value={assignment.monthlyPaymentDate} onChange={(e) => setAssignment({ ...assignment, monthlyPaymentDate: e.target.value })} /></label>
              <label className="field"><span>Initial fee status</span><select value={assignment.initialPaid ? 'paid' : 'unpaid'} onChange={(e) => setAssignment({ ...assignment, initialPaid: e.target.value === 'paid' })}><option value="unpaid">Unpaid</option><option value="paid">Paid</option></select></label>
            </div>
          </form>
        </Modal>
      ) : null}

      {paymentModal ? (
        <Modal title="Record service payment" subtitle={paymentModal.service_name} onClose={() => setPaymentModal(null)} size="sm" footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setPaymentModal(null)} disabled={saving}>Cancel</button>
          <button type="submit" form="payment-form" className="btn btn-primary" disabled={saving}>Record payment</button>
        </>}>
          <form id="payment-form" className="form" onSubmit={savePayment}>
            {actionError ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{actionError}</span></div> : null}
            <label className="field"><span>Payment type</span><select value={payment.paymentType} onChange={(e) => setPayment({ ...payment, paymentType: e.target.value })}><option value="initial">Initial fee</option><option value="monthly">Monthly subscription</option><option value="other">Other</option></select></label>
            <label className="field"><span>Amount ({currency})</span><input type="number" min="0" step="0.01" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></label>
            <label className="field"><span>Paid on</span><input type="date" value={payment.paidOn} onChange={(e) => setPayment({ ...payment, paidOn: e.target.value })} /></label>
            <label className="field"><span>Method</span><input value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })} placeholder="Cash, bank transfer, mobile money..." /></label>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
