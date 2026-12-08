import { useState } from 'react';
import { api } from '../api.js';
import { amountToCents, centsToInput, formatMoney, todayISO } from '../format.js';
import { DOCUMENT_TYPES } from '../documents.js';
import Icon from './Icons.jsx';
import Modal from './Modal.jsx';

const EMPTY_ITEM = { description: '', quantity: '1', unitPrice: '' };

function addDaysISO(iso, days) {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function defaultTerms(type) {
  return type === 'quotation'
    ? 'This quotation is valid until the date shown above. Prices are subject to change after expiry.'
    : 'Payment is due by the date shown above.';
}

function initialItems(document) {
  if (!document?.items?.length) return [{ ...EMPTY_ITEM }];
  return document.items.map((item) => ({
    description: item.description,
    quantity: String(Number(item.quantity)),
    unitPrice: centsToInput(item.unit_price_cents),
  }));
}

export default function DocumentForm({ type, document, currency, onSaved, onClose }) {
  const editing = Boolean(document?.id);
  const meta = DOCUMENT_TYPES[type];
  const today = todayISO();

  const [form, setForm] = useState(() => ({
    clientName: document?.client_name || '',
    clientEmail: document?.client_email || '',
    clientPhone: document?.client_phone || '',
    clientAddress: document?.client_address || '',
    issueDate: document?.issue_date || today,
    validUntil:
      document?.valid_until || addDaysISO(today, type === 'quotation' ? 30 : 14),
    taxRate: document ? String(Number(document.tax_rate)) : '0',
    discount: document ? centsToInput(document.discount_cents) : '',
    notes: document?.notes || '',
    terms: document?.terms || defaultTerms(type),
  }));
  const [items, setItems] = useState(() => initialItems(document));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const subtotalCents = items.reduce((sum, item) => {
    const quantity = Number(item.quantity) || 0;
    return sum + Math.round(quantity * amountToCents(item.unitPrice));
  }, 0);
  const discountCents = amountToCents(form.discount);
  const taxRate = Number(form.taxRate) || 0;
  const taxCents = Math.round(((subtotalCents - discountCents) * taxRate) / 100);
  const totalCents = subtotalCents - discountCents + taxCents;

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateItem(index, field, value) {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item
      )
    );
  }

  function addItem() {
    setItems((current) => [...current, { ...EMPTY_ITEM }]);
  }

  function removeItem(index) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!form.clientName.trim()) {
      setError('Please add the client name.');
      return;
    }
    if (!form.issueDate) {
      setError('Please choose an issue date.');
      return;
    }
    if (form.validUntil && form.validUntil < form.issueDate) {
      setError(`${meta.dateLabel} cannot be before the issue date.`);
      return;
    }
    if (!items.length) {
      setError('Add at least one line item.');
      return;
    }
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item.description.trim()) {
        setError(`Line ${index + 1} needs a description.`);
        return;
      }
      if (!(Number(item.quantity) > 0)) {
        setError(`Line ${index + 1} needs a quantity greater than zero.`);
        return;
      }
      if (!(amountToCents(item.unitPrice) >= 0)) {
        setError(`Line ${index + 1} needs a valid unit price.`);
        return;
      }
    }
    if (discountCents > subtotalCents) {
      setError('Discount cannot be greater than the subtotal.');
      return;
    }
    if (taxRate < 0 || taxRate > 100) {
      setError('Tax rate must be between 0 and 100.');
      return;
    }

    const payload = {
      type,
      clientName: form.clientName.trim(),
      clientEmail: form.clientEmail.trim(),
      clientPhone: form.clientPhone.trim(),
      clientAddress: form.clientAddress.trim(),
      issueDate: form.issueDate,
      validUntil: form.validUntil || null,
      currency,
      taxRate,
      discountCents,
      notes: form.notes,
      terms: form.terms,
      items: items.map((item) => ({
        description: item.description.trim(),
        quantity: Number(item.quantity),
        unitPriceCents: amountToCents(item.unitPrice),
      })),
    };

    try {
      setSaving(true);
      const saved = editing
        ? await api.put(`/documents/${document.id}`, payload)
        : await api.post('/documents', payload);
      onSaved(saved);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={editing ? `Edit ${meta.label.toLowerCase()}` : `New ${meta.label.toLowerCase()}`}
      subtitle={
        editing
          ? `Update ${document.number} and save your changes.`
          : `Create a ${meta.label.toLowerCase()} for a client.`
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="document-form" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}
            {editing ? 'Save changes' : `Create ${meta.label.toLowerCase()}`}
          </button>
        </>
      }
    >
      <form id="document-form" className="form" onSubmit={handleSubmit}>
        {error ? (
          <div className="alert alert-error" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="form-section">
          <h3>Client details</h3>
          <div className="form-grid">
            <label className="field field-full">
              <span>Client name</span>
              <input
                type="text"
                placeholder="Company or person you are billing"
                maxLength={160}
                value={form.clientName}
                onChange={(event) => update('clientName', event.target.value)}
                autoFocus
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                placeholder="client@example.com"
                maxLength={160}
                value={form.clientEmail}
                onChange={(event) => update('clientEmail', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                type="text"
                placeholder="Optional"
                maxLength={40}
                value={form.clientPhone}
                onChange={(event) => update('clientPhone', event.target.value)}
              />
            </label>
            <label className="field field-full">
              <span>Address</span>
              <textarea
                rows={2}
                placeholder="Billing address"
                maxLength={300}
                value={form.clientAddress}
                onChange={(event) => update('clientAddress', event.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <h3>Document details</h3>
          <div className="form-grid">
            <label className="field">
              <span>Issue date</span>
              <input
                type="date"
                value={form.issueDate}
                onChange={(event) => update('issueDate', event.target.value)}
              />
            </label>
            <label className="field">
              <span>{meta.dateLabel}</span>
              <input
                type="date"
                value={form.validUntil}
                onChange={(event) => update('validUntil', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Tax rate (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                value={form.taxRate}
                onChange={(event) => update('taxRate', event.target.value)}
              />
            </label>
            <label className="field">
              <span>Discount ({currency})</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={form.discount}
                onChange={(event) => update('discount', event.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-head">
            <h3>Line items</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={addItem}>
              <Icon name="plus" size={15} />
              Add line
            </button>
          </div>

          <div className="doc-item-editor">
            <table className="doc-item-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="doc-qty">Qty</th>
                  <th className="doc-price">Unit price ({currency})</th>
                  <th className="align-right">Amount</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const amount = Math.round((Number(item.quantity) || 0) * amountToCents(item.unitPrice));
                  return (
                    <tr key={index}>
                      <td>
                        <input
                          type="text"
                          placeholder="What are you charging for?"
                          maxLength={200}
                          value={item.description}
                          onChange={(event) => updateItem(index, 'description', event.target.value)}
                        />
                      </td>
                      <td className="doc-qty">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={item.quantity}
                          onChange={(event) => updateItem(index, 'quantity', event.target.value)}
                        />
                      </td>
                      <td className="doc-price">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={item.unitPrice}
                          onChange={(event) => updateItem(index, 'unitPrice', event.target.value)}
                        />
                      </td>
                      <td className="align-right doc-line-total">{formatMoney(amount, currency)}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Remove line"
                          onClick={() => removeItem(index)}
                          disabled={items.length === 1}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="doc-totals">
          <div className="doc-total-row">
            <span>Subtotal</span>
            <strong>{formatMoney(subtotalCents, currency)}</strong>
          </div>
          {discountCents > 0 ? (
            <div className="doc-total-row">
              <span>Discount</span>
              <strong>−{formatMoney(discountCents, currency)}</strong>
            </div>
          ) : null}
          {taxCents > 0 ? (
            <div className="doc-total-row">
              <span>Tax ({taxRate}%)</span>
              <strong>{formatMoney(taxCents, currency)}</strong>
            </div>
          ) : null}
          <div className="doc-total-row grand">
            <span>Total</span>
            <strong>{formatMoney(totalCents, currency)}</strong>
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Notes</span>
            <textarea
              rows={3}
              placeholder="Anything the client should know"
              maxLength={2000}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
            />
          </label>
          <label className="field">
            <span>Terms &amp; conditions</span>
            <textarea
              rows={3}
              placeholder="Payment terms or conditions"
              maxLength={2000}
              value={form.terms}
              onChange={(event) => update('terms', event.target.value)}
            />
          </label>
        </div>
      </form>
    </Modal>
  );
}
