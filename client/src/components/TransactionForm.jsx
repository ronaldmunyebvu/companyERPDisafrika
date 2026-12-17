import { useState } from 'react';
import { api } from '../api.js';
import { amountToCents, centsToInput, todayISO } from '../format.js';
import Icon from './Icons.jsx';
import Modal from './Modal.jsx';

const PAYMENT_METHODS = [
  'Cash',
  'Bank transfer',
  'Mobile money',
  'Card',
  'Cheque',
  'Other',
];

export default function TransactionForm({ transaction, categories, services = [], currency, onSaved, onClose }) {
  const editing = Boolean(transaction?.id);
  const [form, setForm] = useState(() => ({
    type: transaction?.type || 'expense',
    amount: transaction ? centsToInput(transaction.amount_cents) : '',
    date: transaction?.date || todayISO(),
    categoryId: transaction?.category_id ? String(transaction.category_id) : '',
    serviceId: transaction?.service_id ? String(transaction.service_id) : '',
    description: transaction?.description || '',
    vendor: transaction?.vendor || '',
    reference: transaction?.reference || '',
    paymentMethod: transaction?.payment_method || '',
    notes: transaction?.notes || '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const categoryOptions = categories.filter((category) => category.type === form.type);

  function update(field, value) {
    setForm((current) => {
      if (field === 'type') {
        const selected = categories.find(
          (category) => String(category.id) === String(current.categoryId)
        );
        return {
          ...current,
          type: value,
          categoryId: selected && selected.type === value ? current.categoryId : '',
        };
      }
      return { ...current, [field]: value };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const amountCents = amountToCents(form.amount);
    if (!form.description.trim()) {
      setError('Please add a short description.');
      return;
    }
    if (amountCents <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    if (!form.date) {
      setError('Please choose a date.');
      return;
    }

    const payload = {
      type: form.type,
      amountCents,
      date: form.date,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      serviceId: form.serviceId ? Number(form.serviceId) : null,
      description: form.description.trim(),
      vendor: form.vendor,
      reference: form.reference,
      paymentMethod: form.paymentMethod,
      notes: form.notes,
    };

    try {
      setSaving(true);
      if (editing) {
        await api.put(`/transactions/${transaction.id}`, payload);
      } else {
        await api.post('/transactions', payload);
      }
      onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={editing ? 'Edit transaction' : 'New transaction'}
      subtitle={
        editing
          ? 'Update the details of this entry.'
          : 'Record money coming in or going out.'
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="transaction-form" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}
            {editing ? 'Save changes' : 'Add transaction'}
          </button>
        </>
      }
    >
      <form id="transaction-form" onSubmit={handleSubmit} className="form">
        {error ? (
          <div className="alert alert-error" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="type-toggle" role="group" aria-label="Transaction type">
          <button
            type="button"
            className={form.type === 'expense' ? 'active expense' : ''}
            onClick={() => update('type', 'expense')}
          >
            <Icon name="arrowUp" size={16} />
            Expense
          </button>
          <button
            type="button"
            className={form.type === 'income' ? 'active income' : ''}
            onClick={() => update('type', 'income')}
          >
            <Icon name="arrowDown" size={16} />
            Income
          </button>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Amount</span>
            <div className="amount-field">
              <span className="amount-currency">{currency}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={form.amount}
                onChange={(event) => update('amount', event.target.value)}
                autoFocus
              />
            </div>
          </label>

          <label className="field">
            <span>Date</span>
            <input
              type="date"
              value={form.date}
              onChange={(event) => update('date', event.target.value)}
            />
          </label>

          <label className="field">
            <span>Category</span>
            <select
              value={form.categoryId}
              onChange={(event) => update('categoryId', event.target.value)}
            >
              <option value="">Uncategorised</option>
              {categoryOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Service</span>
            <select
              value={form.serviceId}
              onChange={(event) => update('serviceId', event.target.value)}
            >
              <option value="">No service</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>{service.name}</option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Payment method</span>
            <select
              value={form.paymentMethod}
              onChange={(event) => update('paymentMethod', event.target.value)}
            >
              <option value="">Not specified</option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
              {form.paymentMethod && !PAYMENT_METHODS.includes(form.paymentMethod) ? (
                <option value={form.paymentMethod}>{form.paymentMethod}</option>
              ) : null}
            </select>
          </label>

          <label className="field field-full">
            <span>Description</span>
            <input
              type="text"
              placeholder={
                form.type === 'income' ? 'e.g. Invoice payment from client' : 'e.g. Office rent for October'
              }
              maxLength={200}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
            />
          </label>

          <label className="field">
            <span>{form.type === 'income' ? 'Client / source' : 'Vendor / payee'}</span>
            <input
              type="text"
              placeholder={form.type === 'income' ? 'Who paid you' : 'Who you paid'}
              maxLength={120}
              value={form.vendor}
              onChange={(event) => update('vendor', event.target.value)}
            />
          </label>

          <label className="field">
            <span>Reference</span>
            <input
              type="text"
              placeholder="Invoice or receipt no."
              maxLength={60}
              value={form.reference}
              onChange={(event) => update('reference', event.target.value)}
            />
          </label>

          <label className="field field-full">
            <span>Notes</span>
            <textarea
              rows={3}
              placeholder="Optional details for your records"
              maxLength={1000}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
            />
          </label>
        </div>
      </form>
    </Modal>
  );
}
