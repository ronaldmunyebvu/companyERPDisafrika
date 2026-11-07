import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';

const CURRENCIES = ['KES', 'USD', 'EUR', 'GBP', 'ZAR', 'NGN', 'TZS', 'UGX', 'GHS', 'INR', 'AED'];

export default function Login() {
  const { user, needsSetup, login, setup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    companyName: 'Disafrika',
    currency: 'KES',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const isSetup = needsSetup;

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (isSetup) {
      if (!form.name.trim()) return setError('Please enter your full name.');
      if (!form.companyName.trim()) return setError('Please enter your company name.');
      if (form.password.length < 8) {
        return setError('Password must be at least 8 characters.');
      }
      if (form.password !== form.confirmPassword) {
        return setError('Passwords do not match.');
      }
    }

    try {
      setBusy(true);
      if (isSetup) {
        await setup({
          name: form.name,
          companyName: form.companyName,
          currency: form.currency,
          email: form.email,
          password: form.password,
        });
      } else {
        await login(form.email, form.password);
      }
      navigate('/', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-hero">
        <div className="auth-brand">
          <div className="brand-mark brand-mark-lg">D</div>
          <div>
            <strong>Disafrika</strong>
            <span>Company accounts</span>
          </div>
        </div>

        <div className="auth-hero-body">
          <p className="eyebrow">Simple, clear bookkeeping</p>
          <h1>
            Know exactly where
            <br />
            your money goes.
          </h1>
          <p className="auth-hero-copy">
            Record income and expenses, organise them by category, and see how the
            business is doing at a glance.
          </p>

          <ul className="auth-points">
            <li>
              <span className="auth-point-icon">
                <Icon name="receipt" size={17} />
              </span>
              Track every expense and payment
            </li>
            <li>
              <span className="auth-point-icon">
                <Icon name="reports" size={17} />
              </span>
              Monthly reports and category breakdowns
            </li>
            <li>
              <span className="auth-point-icon">
                <Icon name="download" size={17} />
              </span>
              Export your records to CSV anytime
            </li>
          </ul>
        </div>

        <p className="auth-hero-foot">Built for Disafrika · Your data stays on your machine.</p>
      </section>

      <section className="auth-panel">
        <div className="auth-mobile-brand">
          <div className="brand-mark">D</div>
          <strong>Disafrika</strong>
        </div>
        <div className="auth-card">
          <header className="auth-card-head">
            <p className="eyebrow">{isSetup ? 'First-time setup' : 'Welcome back'}</p>
            <h2>{isSetup ? 'Create your account' : 'Sign in to your accounts'}</h2>
            <p>
              {isSetup
                ? 'Set up the administrator account and company details to get started.'
                : 'Enter your credentials to continue to the dashboard.'}
            </p>
          </header>

          <form onSubmit={handleSubmit} className="form auth-form">
            {error ? (
              <div className="alert alert-error" role="alert">
                <Icon name="alert" size={18} />
                <span>{error}</span>
              </div>
            ) : null}

            {isSetup ? (
              <>
                <div className="form-grid">
                  <label className="field">
                    <span>Your name</span>
                    <input
                      type="text"
                      placeholder="Full name"
                      autoComplete="name"
                      value={form.name}
                      onChange={(event) => update('name', event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Company name</span>
                    <input
                      type="text"
                      placeholder="Company name"
                      value={form.companyName}
                      onChange={(event) => update('companyName', event.target.value)}
                    />
                  </label>
                </div>

                <label className="field">
                  <span>Currency</span>
                  <select
                    value={form.currency}
                    onChange={(event) => update('currency', event.target.value)}
                  >
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}

            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                placeholder="you@company.com"
                autoComplete="email"
                value={form.email}
                onChange={(event) => update('email', event.target.value)}
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                type="password"
                placeholder={isSetup ? 'At least 8 characters' : 'Your password'}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
              />
            </label>

            {isSetup ? (
              <label className="field">
                <span>Confirm password</span>
                <input
                  type="password"
                  placeholder="Repeat your password"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={(event) => update('confirmPassword', event.target.value)}
                />
              </label>
            ) : null}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? <span className="btn-spinner" /> : <Icon name="arrowRight" size={17} />}
              {isSetup ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="auth-note">
            <Icon name="lock" size={14} />
            Your records are stored securely on this computer.
          </p>
        </div>
      </section>
    </div>
  );
}
