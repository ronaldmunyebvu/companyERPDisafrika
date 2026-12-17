import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Cashbook from './pages/Cashbook.jsx';
import Categories from './pages/Categories.jsx';
import Clients from './pages/Clients.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Documents from './pages/Documents.jsx';
import Login from './pages/Login.jsx';
import Projects from './pages/Projects.jsx';
import Reports from './pages/Reports.jsx';
import Services from './pages/Services.jsx';
import Settings from './pages/Settings.jsx';
import Transactions from './pages/Transactions.jsx';

function FullPageLoader() {
  return (
    <div className="full-loader">
      <span className="spinner spinner-lg" />
      <span>Loading Disafrika Accounts…</span>
    </div>
  );
}

function Protected() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Layout />;
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <FullPageLoader />;

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        <Route index element={<Dashboard />} />
        <Route path="/services" element={<Services />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/cashbook" element={<Cashbook />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/quotations" element={<Documents key="quotations" type="quotation" />} />
        <Route path="/invoices" element={<Documents key="invoices" type="invoice" />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  );
}
