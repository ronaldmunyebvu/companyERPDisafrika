import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, queryString } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { formatDate, formatMoney } from '../format.js';

const PAGE_SIZE = 15;

const EMPTY_FILTERS = {
  q: '',
  type: '',
  categoryId: '',
  serviceId: '',
  from: '',
  to: '',
  page: 1,
};

export default function Transactions() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const newParam = searchParams.get('new');

  useEffect(() => {
    Promise.all([api.get('/categories'), api.get('/services')])
      .then(([categoryRows, serviceRows]) => {
        setCategories(categoryRows);
        setServices(serviceRows);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => {
    if (newParam === '1') setEditing({});
  }, [newParam]);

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
      .get(`/transactions${queryString({ ...filters, limit: PAGE_SIZE })}`)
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
  }, [
    filters.q,
    filters.type,
    filters.categoryId,
    filters.serviceId,
    filters.from,
    filters.to,
    filters.page,
    reloadKey,
  ]);

  function updateFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value, page: 1 }));
  }

  function clearFilters() {
    setSearchText('');
    setFilters(EMPTY_FILTERS);
  }

  function reload() {
    setReloadKey((key) => key + 1);
  }

  function closeForm() {
    setEditing(null);
    if (newParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await api.delete(`/transactions/${deleting.id}`);
      setDeleting(null);
      reload();
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  const hasFilters =
    filters.q || filters.type || filters.categoryId || filters.serviceId || filters.from || filters.to;
  const exportHref = `/api/transactions/export.csv${queryString({
    q: filters.q,
    type: filters.type,
    categoryId: filters.categoryId,
    serviceId: filters.serviceId,
    from: filters.from,
    to: filters.to,
  })}`;
  const start = data.total === 0 ? 0 : (data.page - 1) * PAGE_SIZE + 1;
  const end = Math.min(data.page * PAGE_SIZE, data.total);

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>All transactions</h2>
          <p className="page-subtitle">Every shilling in and out, in one place.</p>
        </div>
        <div className="toolbar-actions">
          <a className="btn btn-ghost" href={exportHref} download>
            <Icon name="download" size={16} />
            Export CSV
          </a>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
            <Icon name="plus" size={16} />
            Add transaction
          </button>
        </div>
      </div>

      <section className="card">
        <div className="filters">
          <label className="search-field">
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search description, vendor, reference…"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </label>

          <select
            aria-label="Type"
            value={filters.type}
            onChange={(event) => updateFilter('type', event.target.value)}
          >
            <option value="">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expenses</option>
          </select>

          <select
            aria-label="Category"
            value={filters.categoryId}
            onChange={(event) => updateFilter('categoryId', event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name} ({category.type === 'income' ? 'income' : 'expense'})
              </option>
            ))}
          </select>

          <select
            aria-label="Service"
            value={filters.serviceId}
            onChange={(event) => updateFilter('serviceId', event.target.value)}
          >
            <option value="">All services</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>{service.name}</option>
            ))}
          </select>

          <label className="filter-date">
            <span>From</span>
            <input
              type="date"
              value={filters.from}
              onChange={(event) => updateFilter('from', event.target.value)}
            />
          </label>
          <label className="filter-date">
            <span>To</span>
            <input
              type="date"
              value={filters.to}
              onChange={(event) => updateFilter('to', event.target.value)}
            />
          </label>

          {hasFilters ? (
            <button type="button" className="btn btn-link" onClick={clearFilters}>
              Clear
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="alert alert-error">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        ) : null}

        {loading && !data.items.length ? (
          <div className="loading-block">
            <span className="spinner" />
            <span>Loading transactions…</span>
          </div>
        ) : data.items.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Service</th>
                  <th>Payment</th>
                  <th>Type</th>
                  <th className="align-right">Amount</th>
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="nowrap">{formatDate(item.date)}</td>
                    <td>
                      <div className="cell-main">{item.description}</div>
                      {item.vendor || item.reference ? (
                        <div className="cell-sub">
                          {[item.vendor, item.reference].filter(Boolean).join(' · ')}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span className="category-pill">
                        <i className="legend-dot" style={{ background: item.category_color }} />
                        {item.category_name}
                      </span>
                    </td>
                    <td>{item.service_name || <span className="muted">-</span>}</td>
                    <td className="muted">{item.payment_method || '—'}</td>
                    <td>
                      <span className={`badge ${item.type}`}>
                        {item.type === 'income' ? 'Income' : 'Expense'}
                      </span>
                    </td>
                    <td className={`align-right amount ${item.type}`}>
                      {item.type === 'income' ? '+' : '−'}
                      {formatMoney(item.amount_cents, currency)}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit"
                          onClick={() => setEditing(item)}
                        >
                          <Icon name="edit" size={16} />
                        </button>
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
              <Icon name="receipt" size={28} />
            </span>
            <h3>{hasFilters ? 'No matching transactions' : 'Your books are empty'}</h3>
            <p>
              {hasFilters
                ? 'Try a different search or date range.'
                : 'Record your first income or expense to start tracking.'}
            </p>
            {hasFilters ? (
              <button type="button" className="btn btn-ghost" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
                <Icon name="plus" size={16} />
                Add transaction
              </button>
            )}
          </div>
        )}
      </section>

      {editing ? (
        <TransactionForm
          transaction={editing.id ? editing : null}
          categories={categories}
          services={services}
          currency={currency}
          onSaved={() => {
            reload();
            closeForm();
          }}
          onClose={closeForm}
        />
      ) : null}

      {deleting ? (
        <Modal
          title="Delete this transaction?"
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
            <strong>{deleting.description}</strong> —{' '}
            {formatMoney(deleting.amount_cents, currency)} on {formatDate(deleting.date)}.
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
