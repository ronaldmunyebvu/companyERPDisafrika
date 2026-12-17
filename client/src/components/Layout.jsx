import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { initials } from '../format.js';
import Icon from './Icons.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/services', label: 'Services', icon: 'services' },
  { to: '/clients', label: 'Clients', icon: 'clients' },
  { to: '/cashbook', label: 'Cashbook', icon: 'cashbook' },
  { to: '/projects', label: 'Projects', icon: 'projects' },
  { to: '/transactions', label: 'Transactions', icon: 'transactions' },
  { to: '/quotations', label: 'Quotations', icon: 'quote' },
  { to: '/invoices', label: 'Invoices', icon: 'invoice' },
  { to: '/categories', label: 'Categories', icon: 'categories' },
  { to: '/reports', label: 'Reports', icon: 'reports' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

const TITLES = {
  '/': 'Dashboard',
  '/services': 'Services',
  '/clients': 'Clients',
  '/cashbook': 'Cashbook',
  '/projects': 'Projects',
  '/transactions': 'Transactions',
  '/quotations': 'Quotations',
  '/invoices': 'Invoices',
  '/categories': 'Categories',
  '/reports': 'Reports',
  '/settings': 'Settings',
};

export default function Layout() {
  const { user, settings, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const company = settings?.company_name || 'Disafrika';
  const title = TITLES[location.pathname] || 'Dashboard';
  const today = new Date().toLocaleDateString('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">D</div>
          <div className="brand-text">
            <strong>{company}</strong>
            <span>Accounts</span>
          </div>
          <button
            type="button"
            className="icon-btn sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main">
          <p className="nav-heading">Workspace</p>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="avatar">{initials(user?.name)}</span>
            <div className="sidebar-user-text">
              <strong>{user?.name}</strong>
              <span>{user?.email}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close menu"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
          >
            <Icon name="menu" size={20} />
          </button>
          <div className="topbar-title">
            <h1>{title}</h1>
            <p>
              {company} <span className="topbar-dot">·</span> {today}
            </p>
          </div>
          <div className="topbar-actions">
            <Link className="btn btn-primary btn-sm" to="/cashbook">
              <Icon name="plus" size={16} />
              <span>Record money</span>
            </Link>
            <span className="avatar avatar-outline" title={user?.name}>
              {initials(user?.name)}
            </span>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
