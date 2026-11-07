import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import { formatMoney, formatNumber } from '../format.js';

const DEFAULT_COLORS = {
  expense: '#ef4444',
  income: '#10b981',
};

export default function Categories() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: '', type: 'expense', color: DEFAULT_COLORS.expense });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  function load() {
    setLoading(true);
    api
      .get('/categories')
      .then((result) => {
        setCategories(result);
        setError('');
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  function openCreate(type) {
    setFormError('');
    setForm({ name: '', type, color: DEFAULT_COLORS[type] });
    setModal({ mode: 'create' });
  }

  function openEdit(category) {
    setFormError('');
    setForm({ name: category.name, type: category.type, color: category.color });
    setModal({ mode: 'edit', category });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Category name is required.');
      return;
    }

    try {
      setSaving(true);
      if (modal.mode === 'edit') {
        await api.put(`/categories/${modal.category.id}`, form);
      } else {
        await api.post('/categories', form);
      }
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
      await api.delete(`/categories/${deleting.id}`);
      setDeleting(null);
      load();
    } catch (requestError) {
      setDeleteError(requestError.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  function renderColumn(type) {
    const rows = categories.filter((category) => category.type === type);
    const total = rows.reduce((sum, category) => sum + Number(category.total), 0);
    const label = type === 'expense' ? 'Expense' : 'Income';

    return (
      <section className="card">
        <div className="card-head">
          <div>
            <h3>{label} categories</h3>
            <p className="card-subtitle">
              {formatNumber(rows.length)} categories · {formatMoney(total, currency)} recorded
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openCreate(type)}>
            <Icon name="plus" size={15} />
            Add
          </button>
        </div>

        {rows.length ? (
          <ul className="category-list">
            {rows.map((category) => (
              <li key={category.id}>
                <span
                  className="category-dot"
                  style={{ background: category.color }}
                  aria-hidden="true"
                />
                <div className="category-main">
                  <strong>{category.name}</strong>
                  <span>
                    {formatNumber(category.usage)}{' '}
                    {Number(category.usage) === 1 ? 'entry' : 'entries'} ·{' '}
                    {formatMoney(category.total, currency)}
                  </span>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title={`Edit ${category.name}`}
                    onClick={() => openEdit(category)}
                  >
                    <Icon name="edit" size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title={`Delete ${category.name}`}
                    onClick={() => {
                      setDeleteError('');
                      setDeleting(category);
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-inline compact">
            <div>
              <strong>No {label.toLowerCase()} categories yet</strong>
              <span>Add one to keep your entries organised.</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openCreate(type)}>
              <Icon name="plus" size={15} />
              Add
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Categories</h2>
          <p className="page-subtitle">
            Group your transactions so reports show where money comes from and goes.
          </p>
        </div>
      </div>

      {error ? (
        <div className="alert alert-error">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && !categories.length ? (
        <div className="loading-block">
          <span className="spinner" />
          <span>Loading categories…</span>
        </div>
      ) : (
        <div className="grid-2">
          {renderColumn('expense')}
          {renderColumn('income')}
        </div>
      )}

      {modal ? (
        <Modal
          title={modal.mode === 'edit' ? 'Edit category' : 'New category'}
          subtitle={
            modal.mode === 'edit'
              ? 'Rename or recolour this category.'
              : 'Create a category for your transactions.'
          }
          size="sm"
          onClose={() => setModal(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setModal(null)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="category-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}
                {modal.mode === 'edit' ? 'Save changes' : 'Create category'}
              </button>
            </>
          }
        >
          <form id="category-form" className="form" onSubmit={handleSubmit}>
            {formError ? (
              <div className="alert alert-error">
                <Icon name="alert" size={18} />
                <span>{formError}</span>
              </div>
            ) : null}

            <label className="field">
              <span>Category name</span>
              <input
                type="text"
                placeholder="e.g. Office supplies"
                maxLength={60}
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                autoFocus
              />
            </label>

            <label className="field">
              <span>Type</span>
              <select
                value={form.type}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    type: event.target.value,
                    color:
                      current.color === DEFAULT_COLORS.expense ||
                      current.color === DEFAULT_COLORS.income
                        ? DEFAULT_COLORS[event.target.value]
                        : current.color,
                  }))
                }
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>

            <label className="field">
              <span>Colour</span>
              <div className="color-field">
                <input
                  type="color"
                  value={form.color}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, color: event.target.value }))
                  }
                />
                <input
                  type="text"
                  value={form.color}
                  maxLength={7}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, color: event.target.value }))
                  }
                />
              </div>
            </label>
          </form>
        </Modal>
      ) : null}

      {deleting ? (
        <Modal
          title="Delete category?"
          subtitle="Only categories with no transactions can be removed."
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
            Delete <strong>{deleting.name}</strong>? It is used by{' '}
            {formatNumber(deleting.usage)} {Number(deleting.usage) === 1 ? 'entry' : 'entries'}.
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
