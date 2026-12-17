import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import RangePicker from '../components/RangePicker.jsx';
import StatCard from '../components/StatCard.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { formatDate, formatMoney, presetRange } from '../format.js';

export default function Cashbook() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [range, setRange] = useState(() => presetRange('this-month'));
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  function load() {
    setLoading(true);
    api.get(`/cashbook?from=${range.from}&to=${range.to}`).then((result) => {
      setData(result);
      setError('');
    }).catch((requestError) => setError(requestError.message)).finally(() => setLoading(false));
  }

  useEffect(() => {
    Promise.all([api.get('/categories'), api.get('/services')])
      .then(([categoryRows, serviceRows]) => { setCategories(categoryRows); setServices(serviceRows); })
      .catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => { load(); }, [range.from, range.to]);

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Cashbook</h2>
          <p className="page-subtitle">Every amount in and out, with running balance and service tags.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({})}><Icon name="plus" size={16} />Record money in / out</button>
      </div>

      <div className="card range-card"><RangePicker range={range} onChange={setRange} /></div>
      {error ? <div className="alert alert-error"><Icon name="alert" size={18} /><span>{error}</span></div> : null}
      {loading && !data ? <div className="loading-block"><span className="spinner" />Loading cashbook...</div> : data ? <>
        <div className="stat-grid">
          <StatCard label="Money in" value={formatMoney(data.totals.money_in_cents, currency)} icon="arrowDown" tone="income" hideDelta />
          <StatCard label="Money out" value={formatMoney(data.totals.money_out_cents, currency)} icon="arrowUp" tone="expense" hideDelta />
          <StatCard label="Net balance" value={formatMoney(data.totals.balance_cents, currency)} icon="wallet" tone="balance" hideDelta />
          <StatCard label="Entries" value={data.totals.count} icon="receipt" tone="neutral" hideDelta />
        </div>

        <div className="grid-2">
          <section className="card"><div className="card-head"><div><h3>Services bringing money in</h3><p className="card-subtitle">Highest income services first</p></div></div>
            {data.money_in_services.length ? <ul className="breakdown">{data.money_in_services.map((row) => <li key={row.name}><div className="breakdown-top"><span className="breakdown-name">{row.name}</span><span className="breakdown-amount amount income">{formatMoney(row.amount_cents, currency)}</span></div></li>)}</ul> : <p className="muted">No service income in this period.</p>}
          </section>
          <section className="card"><div className="card-head"><div><h3>Services causing money out</h3><p className="card-subtitle">Highest service costs first</p></div></div>
            {data.money_out_services.length ? <ul className="breakdown">{data.money_out_services.map((row) => <li key={row.name}><div className="breakdown-top"><span className="breakdown-name">{row.name}</span><span className="breakdown-amount amount expense">{formatMoney(row.amount_cents, currency)}</span></div></li>)}</ul> : <p className="muted">No service costs in this period.</p>}
          </section>
        </div>

        <section className="card"><div className="card-head"><div><h3>Cashbook history</h3><p className="card-subtitle">Date, source, category, service and balance</p></div></div>
          {data.items.length ? <div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Service</th><th>Type</th><th className="align-right">Amount</th><th className="align-right">Balance</th><th className="align-right">Actions</th></tr></thead><tbody>
            {data.items.map((item) => <tr key={item.id}>
              <td className="nowrap">{formatDate(item.date)}</td>
              <td><div className="cell-main">{item.description}</div>{item.vendor ? <div className="cell-sub">{item.vendor}</div> : null}</td>
              <td>{item.category_name}</td>
              <td>{item.service_name || <span className="muted">-</span>}</td>
              <td><span className={`badge ${item.type}`}>{item.type === 'income' ? 'Money in' : 'Money out'}</span></td>
              <td className={`align-right amount ${item.type}`}>{item.type === 'income' ? '+' : '-'}{formatMoney(item.amount_cents, currency)}</td>
              <td className="align-right amount">{formatMoney(item.running_balance_cents, currency)}</td>
              <td><div className="row-actions"><button type="button" className="icon-btn" title="Edit" onClick={() => setEditing(item)}><Icon name="edit" size={16} /></button></div></td>
            </tr>)}
          </tbody></table></div> : <div className="empty-state"><span className="empty-icon"><Icon name="cashbook" size={28} /></span><h3>No cashbook entries</h3><p>Record money in or money out to start your cashbook.</p></div>}
        </section>
      </> : null}

      {editing ? <TransactionForm transaction={editing.id ? editing : null} categories={categories} services={services} currency={currency} onSaved={() => { setEditing(null); load(); }} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
