import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icons.jsx';
import { formatMoney, initials, todayISO } from '../format.js';

const CURRENCIES = ['KES', 'USD', 'EUR', 'GBP', 'ZAR', 'NGN', 'TZS', 'UGX', 'GHS', 'INR', 'AED'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export default function Settings() {
  const { user, settings, setSettings } = useAuth();
  const [profile, setProfile] = useState({
    companyName: '',
    currency: 'KES',
    email: '',
    phone: '',
    address: '',
    taxId: '',
    fiscalYearStart: 1,
  });
  const [profileError, setProfileError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setProfile({
      companyName: settings.company_name || '',
      currency: settings.currency || 'KES',
      email: settings.email || '',
      phone: settings.phone || '',
      address: settings.address || '',
      taxId: settings.tax_id || '',
      fiscalYearStart: settings.fiscal_year_start || 1,
    });
  }, [settings]);

  function updateProfile(field, value) {
    setProfileSaved(false);
    setProfile((current) => ({ ...current, [field]: value }));
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileError('');
    setProfileSaved(false);
    try {
      setSavingProfile(true);
      const updated = await api.put('/settings', profile);
      setSettings(updated);
      setProfileSaved(true);
    } catch (requestError) {
      setProfileError(requestError.message);
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setPasswordError('');
    setPasswordSaved(false);

    if (passwords.newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (passwords.newPassword !== passwords.confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    try {
      setSavingPassword(true);
      await api.post('/auth/change-password', {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordSaved(true);
    } catch (requestError) {
      setPasswordError(requestError.message);
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Settings</h2>
          <p className="page-subtitle">Company details, currency and account security.</p>
        </div>
      </div>

      <div className="grid-2">
        <section className="card card-wide">
          <div className="card-head">
            <div>
              <h3>Company profile</h3>
              <p className="card-subtitle">Used on reports and exports</p>
            </div>
          </div>

          <form className="form" onSubmit={saveProfile}>
            {profileError ? (
              <div className="alert alert-error">
                <Icon name="alert" size={18} />
                <span>{profileError}</span>
              </div>
            ) : null}
            {profileSaved ? (
              <div className="alert alert-success">
                <Icon name="check" size={18} />
                <span>Company profile saved.</span>
              </div>
            ) : null}

            <div className="form-grid">
              <label className="field">
                <span>Company name</span>
                <input
                  type="text"
                  maxLength={120}
                  value={profile.companyName}
                  onChange={(event) => updateProfile('companyName', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Currency</span>
                <input
                  type="text"
                  list="currency-options"
                  maxLength={3}
                  value={profile.currency}
                  onChange={(event) =>
                    updateProfile('currency', event.target.value.toUpperCase())
                  }
                />
                <datalist id="currency-options">
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code} />
                  ))}
                </datalist>
                <small className="field-hint">
                  Example: {formatMoney(125000, profile.currency || 'KES')}
                </small>
              </label>

              <label className="field">
                <span>Company email</span>
                <input
                  type="email"
                  maxLength={160}
                  placeholder="accounts@company.com"
                  value={profile.email}
                  onChange={(event) => updateProfile('email', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Phone</span>
                <input
                  type="tel"
                  maxLength={40}
                  placeholder="+254 700 000 000"
                  value={profile.phone}
                  onChange={(event) => updateProfile('phone', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Tax / registration no.</span>
                <input
                  type="text"
                  maxLength={60}
                  value={profile.taxId}
                  onChange={(event) => updateProfile('taxId', event.target.value)}
                />
              </label>

              <label className="field">
                <span>Fiscal year starts</span>
                <select
                  value={profile.fiscalYearStart}
                  onChange={(event) =>
                    updateProfile('fiscalYearStart', Number(event.target.value))
                  }
                >
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index + 1}>
                      {month}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field field-full">
                <span>Address</span>
                <textarea
                  rows={2}
                  maxLength={300}
                  placeholder="Street, city, country"
                  value={profile.address}
                  onChange={(event) => updateProfile('address', event.target.value)}
                />
              </label>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                {savingProfile ? <span className="btn-spinner" /> : <Icon name="check" size={16} />}
                Save profile
              </button>
            </div>
          </form>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <h3>Your account</h3>
                <p className="card-subtitle">Administrator access</p>
              </div>
            </div>
            <div className="account-card">
              <span className="avatar avatar-lg">{initials(user?.name)}</span>
              <div>
                <strong>{user?.name}</strong>
                <span>{user?.email}</span>
              </div>
            </div>
            <p className="muted small signed-in">
              <Icon name="lock" size={14} />
              Signed in to {settings?.company_name || 'Disafrika'} accounts
            </p>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>Change password</h3>
                <p className="card-subtitle">Keep your account secure</p>
              </div>
            </div>

            <form className="form" onSubmit={savePassword}>
              {passwordError ? (
                <div className="alert alert-error">
                  <Icon name="alert" size={18} />
                  <span>{passwordError}</span>
                </div>
              ) : null}
              {passwordSaved ? (
                <div className="alert alert-success">
                  <Icon name="check" size={18} />
                  <span>Password updated.</span>
                </div>
              ) : null}

              <label className="field">
                <span>Current password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={passwords.currentPassword}
                  onChange={(event) =>
                    setPasswords((current) => ({
                      ...current,
                      currentPassword: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="field">
                <span>New password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={passwords.newPassword}
                  onChange={(event) =>
                    setPasswords((current) => ({
                      ...current,
                      newPassword: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="field">
                <span>Confirm new password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.confirmPassword}
                  onChange={(event) =>
                    setPasswords((current) => ({
                      ...current,
                      confirmPassword: event.target.value,
                    }))
                  }
                />
              </label>
              <button type="submit" className="btn btn-ghost btn-block" disabled={savingPassword}>
                {savingPassword ? <span className="btn-spinner" /> : null}
                Update password
              </button>
            </form>
          </section>
        </div>
      </div>

      <p className="muted small page-foot">
        Disafrika Accounts · Data stored locally · {todayISO()}
      </p>
    </div>
  );
}
