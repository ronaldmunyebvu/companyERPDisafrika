import { useEffect, useState } from 'react';
import { api, queryString } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DOCUMENT_TYPES, statusClass, statusLabel } from '../documents.js';
import { formatDate, formatMoney, formatNumber } from '../format.js';
import DocumentForm from '../components/DocumentForm.jsx';
import DocumentView from '../components/DocumentView.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import StatCard from '../components/StatCard.jsx';

const PAGE_SIZE = 15;

const EMPTY_FILTERS = { q: '', status: '', page: 1 };

export default function Documents({ type }) {
  const { settings } = useAuth();
  const meta = DOCUMENT_TYPES[type];
  const currency = settings?.currency || 'KES';

  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    pages: 1,
    summary: {},
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [viewingId, setViewingId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [openingId, setOpeningId] = useState(null);
  const [convertingId, setConvertingId] = useState(null);
  const [actionError, setActionError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => {
        if (current.q === searchText) return current;
        return { ...current, q: searchText, page: 1 };
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    api
      .get(`/documents${queryString({ type, ...filters, limit: PAGE_SIZE })}`)
      .then((result) => {
        if (ignore) return;
        setData(result);
        setError('');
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
  }, [type, filters.q, filters.status, filters.page, reloadKey]);

  function reload() {
    setReloadKey((key) => key + 1);
  }

  function updateFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value, page: 1 }));
  }

  function clearFilters() {
    setSearchText('');
    setFilters(EMPTY_FILTERS);
  }

  async function openEdit(item) {
    setActionError('');
    setOpeningId(item.id);
    try {
      const full = await api.get(`/documents/${item.id}`);
      setEditing(full);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setOpeningId(null);
    }
  }

  async function convertItem(item) {
    setActionError('');
    setConvertingId(item.id);
    try {
      const invoice = await api.post(`/documents/${item.id}/convert`);
      reload();
      setViewingId(invoice.id);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setConvertingId(null);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await api.delete(`/documents/${deleting.id}`);
      setDeleting(null);
      reload();
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  const summary = data.summary || {};
  const cards =
    type === 'quotation'
      ? [
          {
            label: 'Total quoted',
            value: formatMoney(summary.total, currency),
            footnote: `${formatNumber(summary.count)} quotations`,
            icon: 'quote',
            tone: 'neutral',
          },
          {
            label: 'Accepted',
            value: formatMoney(summary.accepted, currency),
            footnote: 'Ready to convert to invoices',
            icon: 'check',
            tone: 'income',
          },
          {
            label: 'In draft',
            value: formatMoney(summary.draft, currency),
            footnote: 'Not sent to clients yet',
            icon: 'edit',
            tone: 'neutral',
          },
        ]
      : [
          {
            label: 'Total billed',
            value: formatMoney(summary.total, currency),
            footnote: `${formatNumber(summary.count)} invoices`,
            icon: 'invoice',
            tone: 'neutral',
          },
          {
            label: 'Paid',
            value: formatMoney(summary.paid, currency),
            footnote: 'Recorded as income',
            icon: 'check',
            tone: 'income',
          },
          {
            label: 'Outstanding',
            value: formatMoney(summary.outstanding, currency),
            footnote: 'Awaiting payment',
            icon: 'alert',
            tone: 'expense',
          },
        ];

  const hasFilters = filters.q || filters.status;
  const exportHref = `/api/documents/export.csv${queryString({
    type,
    q: filters.q,
    status: filters.status,
  })}`;
  const start = data.total === 0 ? 0 : (data.page - 1) * PAGE_SIZE + 1;
  const end = Math.min(data.page * PAGE_SIZE, data.total);

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>{meta.plural}</h2>
          <p className="page-subtitle">
            {type === 'quotation'
              ? 'Price work for clients, then turn accepted quotes into invoices.'
              : 'Bill clients, track what is paid, and record income automatically.'}
          </p>
        </div>
        <div className="toolbar-actions">
          <a className="btn btn-ghost" href={exportHref} download>
            <Icon name="download" size={16} />
            Export CSV
          </a>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
            <Icon name="plus" size={16} />
            New {meta.label.toLowerCase()}
          </button>
        </div>
      </div>

      <div className="stat-grid">
        {cards.map((card) => (
          <StatCard
            key={card.label}
            label={card.label}
            value={card.value}
            icon={card.icon}
            tone={card.tone}
            footnote={card.footnote}
            hideDelta
          />
        ))}
      </div>

      <section className="card">
        <div className="filters">
          <label className="search-field">
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search number, client, email…"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </label>

          <select
            aria-label="Status"
            value={filters.status}
            onChange={(event) => updateFilter('status', event.target.value)}
          >
            <option value="">All statuses</option>
            {meta.statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>

          {hasFilters ? (
            <button type="button" className="btn btn-link" onClick={clearFilters}>
              Clear
            </button>
          ) : null}
        </div>

        {actionError ? (
          <div className="alert alert-error">
            <Icon name="alert" size={18} />
            <span>{actionError}</span>
          </div>
        ) : null}

        {error ? (
          <div className="alert alert-error">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        {loading && !data.items.length ? (
          <div className="loading-block">
            <span className="spinner" />
            <span>Loading {meta.plural.toLowerCase()}…</span>
          </div>
        ) : data.items.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Client</th>
                  <th>Issued</th>
                  <th>{meta.dateLabel}</th>
                  <th>Status</th>
                  <th className="align-right">Total</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <button
                        type="button"
                        className="doc-number-link"
                        onClick={() => setViewingId(item.id)}
                      >
                        {item.number}
                      </button>
                      <div className="cell-sub">
                        {item.item_count} {item.item_count === 1 ? 'line' : 'lines'}
                      </div>
                    </td>
                    <td>
                      <div className="cell-main">{item.client_name}</div>
                      {item.client_email ? (
                        <div className="cell-sub">{item.client_email}</div>
                      ) : null}
                    </td>
                    <td className="nowrap">{formatDate(item.issue_date)}</td>
                    <td className="nowrap">
                      {item.valid_until ? formatDate(item.valid_until) : '—'}
                    </td>
                    <td>
                      <span className={statusClass(item.status)}>
                        {statusLabel(item.status)}
                      </span>
                    </td>
                    <td className="align-right amount">
                      {formatMoney(item.total_cents, item.currency || currency)}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          title="View"
                          onClick={() => setViewingId(item.id)}
                        >
                          <Icon name="eye" size={16} />
                        </button>
                        {type === 'quotation' &&
                        !item.converted_to_id &&
                        !['declined', 'expired'].includes(item.status) ? (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Convert to invoice"
                            onClick={() => convertItem(item)}
                            disabled={convertingId === item.id}
                          >
                            {convertingId === item.id ? (
                              <span className="btn-spinner" />
                            ) : (
                              <Icon name="arrowRight" size={16} />
                            )}
                          </button>
                        ) : null}
                        {item.status !== 'paid' && !item.converted_to_id ? (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Edit"
                            onClick={() => openEdit(item)}
                            disabled={openingId === item.id}
                          >
                            {openingId === item.id ? (
                              <span className="btn-spinner" />
                            ) : (
                              <Icon name="edit" size={16} />
                            )}
                          </button>
                        ) : null}
                        {item.status !== 'paid' ? (
                          <button
                            type="button"
                            className="icon-btn danger"
                            title="Delete"
                            onClick={() => {
                              setDeleteError('');
                              setDeleting(item);
                            }}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="table-foot">
              <span className="muted">
                Showing {start}–{end} of {data.total}
              </span>
              <div className="pager">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={data.page <= 1}
                  onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
                >
                  <Icon name="chevronLeft" size={15} />
                  Previous
                </button>
                <span className="pager-label">
                  Page {data.page} of {data.pages}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={data.page >= data.pages}
                  onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
                >
                  Next
                  <Icon name="chevronRight" size={15} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <Icon name={meta.icon} size={28} />
            </span>
            <h3>{hasFilters ? `No matching ${meta.plural.toLowerCase()}` : `No ${meta.plural.toLowerCase()} yet`}</h3>
            <p>
              {hasFilters
                ? 'Try a different search or status.'
                : `Create your first ${meta.label.toLowerCase()} to start ${
                    type === 'quotation' ? 'quoting clients' : 'billing clients'
                  }.`}
            </p>
            {hasFilters ? (
              <button type="button" className="btn btn-ghost" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
                <Icon name="plus" size={16} />
                New {meta.label.toLowerCase()}
              </button>
            )}
          </div>
        )}
      </section>

      {editing ? (
        <DocumentForm
          type={type}
          document={editing.id ? editing : null}
          currency={currency}
          onSaved={(saved) => {
            setEditing(null);
            reload();
            setViewingId(saved.id);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {viewingId ? (
        <DocumentView
          documentId={viewingId}
          onClose={() => setViewingId(null)}
          onChanged={reload}
          onEdit={(document) => {
            setViewingId(null);
            setEditing(document);
          }}
        />
      ) : null}

      {deleting ? (
        <Modal
          title={`Delete this ${meta.label.toLowerCase()}?`}
          subtitle="This action cannot be undone."
          size="sm"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeleting(null)}
                disabled={deleteBusy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={confirmDelete}
                disabled={deleteBusy}
              >
                {deleteBusy ? <span className="btn-spinner" /> : <Icon name="trash" size={16} />}
                Delete
              </button>
            </>
          }
        >
          <p className="confirm-text">
            <strong>{deleting.number}</strong> for {deleting.client_name} —{' '}
            {formatMoney(deleting.total_cents, deleting.currency || currency)}.
          </p>
          {deleteError ? (
            <div className="alert alert-error">
              <Icon name="alert" size={18} />
              <span>{deleteError}</span>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
