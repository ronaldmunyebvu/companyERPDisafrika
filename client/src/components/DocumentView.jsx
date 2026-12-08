import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DOCUMENT_TYPES, statusClass, statusLabel } from '../documents.js';
import { downloadDocument, printDocument } from '../documentPrint.js';
import { formatDate, formatMoney } from '../format.js';
import Icon from './Icons.jsx';
import Modal from './Modal.jsx';

function DocumentItems({ document, currency }) {
  return (
    <div className="table-wrap doc-view-table">
      <table className="table compact">
        <thead>
          <tr>
            <th>Description</th>
            <th className="align-right">Qty</th>
            <th className="align-right">Unit price</th>
            <th className="align-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {(document.items || []).map((item) => (
            <tr key={item.id}>
              <td>{item.description}</td>
              <td className="align-right">
                {Number(item.quantity).toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </td>
              <td className="align-right">{formatMoney(item.unit_price_cents, currency)}</td>
              <td className="align-right amount">{formatMoney(item.amount_cents, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Totals({ document, currency }) {
  return (
    <div className="doc-totals">
      <div className="doc-total-row">
        <span>Subtotal</span>
        <strong>{formatMoney(document.subtotal_cents, currency)}</strong>
      </div>
      {Number(document.discount_cents) > 0 ? (
        <div className="doc-total-row">
          <span>Discount</span>
          <strong>−{formatMoney(document.discount_cents, currency)}</strong>
        </div>
      ) : null}
      {Number(document.tax_cents) > 0 ? (
        <div className="doc-total-row">
          <span>Tax ({Number(document.tax_rate)}%)</span>
          <strong>{formatMoney(document.tax_cents, currency)}</strong>
        </div>
      ) : null}
      <div className="doc-total-row grand">
        <span>Total</span>
        <strong>{formatMoney(document.total_cents, currency)}</strong>
      </div>
    </div>
  );
}

export default function DocumentView({ documentId, onClose, onEdit, onChanged }) {
  const { settings } = useAuth();
  const [document, setDocument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    api
      .get(`/documents/${documentId}`)
      .then((result) => {
        if (!ignore) setDocument(result);
      })
      .catch((requestError) => {
        if (!ignore) setError(requestError.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [documentId]);

  const meta = DOCUMENT_TYPES[document?.type || 'invoice'];
  const currency = document?.currency || settings?.currency || 'KES';

  async function changeStatus(status) {
    setBusy(status);
    setError('');
    setNotice('');
    try {
      const updated = await api.put(`/documents/${document.id}/status`, { status });
      setDocument(updated);
      setNotice(
        status === 'paid'
          ? 'Marked as paid. An income transaction was recorded in your books.'
          : `Status changed to ${statusLabel(status)}.`
      );
      onChanged?.();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  }

  async function convertToInvoice() {
    setBusy('convert');
    setError('');
    setNotice('');
    try {
      const invoice = await api.post(`/documents/${document.id}/convert`);
      setDocument(invoice);
      setNotice(`Converted to invoice ${invoice.number}.`);
      onChanged?.();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  }

  const canEdit = document && document.status !== 'paid' && !document.converted_to_id;
  const canConvert =
    document &&
    document.type === 'quotation' &&
    !document.converted_to_id &&
    !['declined', 'expired'].includes(document.status);

  return (
    <Modal
      title={
        loading
          ? 'Loading document'
          : `${meta.label} ${document?.number || ''}`
      }
      subtitle={document ? document.client_name : undefined}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          {document ? (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => downloadDocument(document, settings)}
              >
                <Icon name="download" size={16} />
                Download
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => printDocument(document, settings)}
              >
                <Icon name="print" size={16} />
                Print / Save PDF
              </button>
            </>
          ) : null}
        </>
      }
    >
      {loading ? (
        <div className="loading-block">
          <span className="spinner" />
          <span>Loading document…</span>
        </div>
      ) : error && !document ? (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      ) : document ? (
        <div className="doc-view">
          {notice ? (
            <div className="alert alert-success" role="status">
              <Icon name="check" size={18} />
              <span>{notice}</span>
            </div>
          ) : null}
          {error ? (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={18} />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="doc-view-top">
            <div>
              <span className={statusClass(document.status)}>
                {statusLabel(document.status)}
              </span>
              <h3 className="doc-view-client">{document.client_name}</h3>
              <div className="doc-view-contact">
                {[document.client_address, document.client_phone, document.client_email]
                  .filter(Boolean)
                  .map((line) => (
                    <span key={line}>{line}</span>
                  ))}
              </div>
            </div>
            <div className="doc-view-actions">
              {canConvert ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={convertToInvoice}
                  disabled={Boolean(busy)}
                >
                  {busy === 'convert' ? (
                    <span className="btn-spinner" />
                  ) : (
                    <Icon name="arrowRight" size={15} />
                  )}
                  Convert to invoice
                </button>
              ) : null}

              {document.type === 'quotation' && document.status === 'draft' ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => changeStatus('sent')}
                  disabled={Boolean(busy)}
                >
                  {busy === 'sent' ? <span className="btn-spinner" /> : <Icon name="send" size={15} />}
                  Mark sent
                </button>
              ) : null}
              {document.type === 'quotation' && document.status === 'sent' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => changeStatus('accepted')}
                    disabled={Boolean(busy)}
                  >
                    {busy === 'accepted' ? (
                      <span className="btn-spinner" />
                    ) : (
                      <Icon name="check" size={15} />
                    )}
                    Mark accepted
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => changeStatus('declined')}
                    disabled={Boolean(busy)}
                  >
                    Mark declined
                  </button>
                </>
              ) : null}

              {document.type === 'invoice' && document.status === 'draft' ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => changeStatus('sent')}
                  disabled={Boolean(busy)}
                >
                  {busy === 'sent' ? <span className="btn-spinner" /> : <Icon name="send" size={15} />}
                  Mark sent
                </button>
              ) : null}
              {document.type === 'invoice' &&
              ['sent', 'overdue'].includes(document.status) ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => changeStatus('paid')}
                  disabled={Boolean(busy)}
                  title="Records an income transaction in your books"
                >
                  {busy === 'paid' ? <span className="btn-spinner" /> : <Icon name="check" size={15} />}
                  Mark paid
                </button>
              ) : null}

              {canEdit ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onEdit(document)}
                  disabled={Boolean(busy)}
                >
                  <Icon name="edit" size={15} />
                  Edit
                </button>
              ) : null}
            </div>
          </div>

          <div className="doc-meta-grid">
            <div>
              <span>Issue date</span>
              <strong>{formatDate(document.issue_date)}</strong>
            </div>
            <div>
              <span>{meta.dateLabel}</span>
              <strong>{document.valid_until ? formatDate(document.valid_until) : '—'}</strong>
            </div>
            <div>
              <span>Currency</span>
              <strong>{currency}</strong>
            </div>
            <div>
              <span>Line items</span>
              <strong>{document.item_count}</strong>
            </div>
          </div>

          <DocumentItems document={document} currency={currency} />

          <div className="doc-view-bottom">
            <div className="doc-view-notes">
              {document.notes ? (
                <div>
                  <span>Notes</span>
                  <p>{document.notes}</p>
                </div>
              ) : null}
              {document.terms ? (
                <div>
                  <span>Terms &amp; conditions</span>
                  <p>{document.terms}</p>
                </div>
              ) : null}
              {document.converted_from_id ? (
                <p className="muted">Created from quotation #{document.converted_from_id}.</p>
              ) : null}
              {document.converted_to_id ? (
                <p className="muted">
                  Converted to invoice #{document.converted_to_id}. This quotation is locked.
                </p>
              ) : null}
            </div>
            <Totals document={document} currency={currency} />
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
