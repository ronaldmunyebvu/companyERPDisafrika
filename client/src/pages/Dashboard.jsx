import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, queryString } from '../api.js';
import { useAuth } from '../auth.jsx';
import CategoryBreakdown from '../components/CategoryBreakdown.jsx';
import Icon from '../components/Icons.jsx';
import MonthlyChart from '../components/MonthlyChart.jsx';
import RangePicker from '../components/RangePicker.jsx';
import StatCard from '../components/StatCard.jsx';
import {
  formatDate,
  formatMoney,
  formatNumber,
  presetRange,
} from '../format.js';

export default function Dashboard() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [range, setRange] = useState(() => presetRange('this-month'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [breakdownType, setBreakdownType] = useState('expense');

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    api
      .get(`/dashboard${queryString(range)}`)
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
  }, [range.from, range.to]);

  const totals = data?.totals;
  const previous = data?.previous;

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Financial overview</h2>
          <p className="page-subtitle">A clear picture of how {settings?.company_name || 'Disafrika'} is doing.</p>
        </div>
        <RangePicker range={range} onChange={setRange} />
      </div>

      {error ? (
        <div className="alert alert-error">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="loading-block">
          <span className="spinner" />
          <span>Loading your numbers…</span>
        </div>
      ) : data ? (
        <>
          <div className="stat-grid">
            <StatCard
              label="Income"
              value={formatMoney(totals.income, currency)}
              icon="arrowDown"
              tone="income"
              current={totals.income}
              previous={previous?.income}
            />
            <StatCard
              label="Expenses"
              value={formatMoney(totals.expense, currency)}
              icon="arrowUp"
              tone="expense"
              current={totals.expense}
              previous={previous?.expense}
              invert
            />
            <StatCard
              label="Net balance"
              value={formatMoney(totals.balance, currency)}
              icon="wallet"
              tone="balance"
              hideDelta
              footnote="Income minus expenses"
            />
            <StatCard
              label="Transactions"
              value={formatNumber(totals.count)}
              icon="receipt"
              tone="neutral"
              current={totals.count}
              previous={previous?.count}
              footnote="vs previous period"
            />
          </div>

          <div className="grid-2">
            <section className="card card-wide">
              <div className="card-head">
                <div>
                  <h3>Monthly cash flow</h3>
                  <p className="card-subtitle">Income and expenses by month</p>
                </div>
              </div>
              <MonthlyChart data={data.monthly} currency={currency} />
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h3>By category</h3>
                  <p className="card-subtitle">Where the money went</p>
                </div>
                <div className="segmented segmented-sm">
                  <button
                    type="button"
                    className={breakdownType === 'expense' ? 'active' : ''}
                    onClick={() => setBreakdownType('expense')}
                  >
                    Expenses
                  </button>
                  <button
                    type="button"
                    className={breakdownType === 'income' ? 'active' : ''}
                    onClick={() => setBreakdownType('income')}
                  >
                    Income
                  </button>
                </div>
              </div>
              <CategoryBreakdown
                rows={data.byCategory}
                currency={currency}
                type={breakdownType}
              />
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>Recent transactions</h3>
                <p className="card-subtitle">The latest activity in your books</p>
              </div>
              <Link to="/transactions" className="text-link">
                View all
                <Icon name="chevronRight" size={15} />
              </Link>
            </div>

            {data.recent?.length ? (
              <ul className="recent-list">
                {data.recent.map((item) => (
                  <li key={item.id}>
                    <span
                      className={`recent-icon ${item.type}`}
                      aria-hidden="true"
                    >
                      <Icon name={item.type === 'income' ? 'arrowDown' : 'arrowUp'} size={17} />
                    </span>
                    <div className="recent-main">
                      <strong>{item.description}</strong>
                      <span>
                        {item.category_name}
                        {item.vendor ? ` · ${item.vendor}` : ''}
                      </span>
                    </div>
                    <span className="recent-date">{formatDate(item.date)}</span>
                    <span className={`recent-amount ${item.type}`}>
                      {item.type === 'income' ? '+' : '−'}
                      {formatMoney(item.amount_cents, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-inline">
                <Icon name="receipt" size={22} />
                <div>
                  <strong>No transactions yet</strong>
                  <span>Start by recording your first income or expense.</span>
                </div>
                <Link to="/transactions?new=1" className="btn btn-primary btn-sm">
                  <Icon name="plus" size={15} />
                  Add transaction
                </Link>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
