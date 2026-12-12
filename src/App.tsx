import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { TenantPage } from './pages/public/TenantPage';
import { Dashboard } from './pages/app/Dashboard';
import { Login } from './pages/auth/Login';
import { StaffRoute } from './components/guards/StaffRoute';
import { HomePage } from './pages/public/HomePage';

/** Stare adresy (vouchery, powrót z płatności) prowadzą na stronę salonu. */
function ToTenantPage() {
  const { tenantSlug = '' } = useParams<{ tenantSlug: string }>();
  return <Navigate to={`/b/${tenantSlug}`} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<Login />} />

      {/* Publiczna strona salonu */}
      <Route path="/b/:tenantSlug" element={<TenantPage />} />

      {/*
        WYŁĄCZONE (zasada twarda 8, Icebox): zakup i realizacja voucherów oraz
        strona powrotu z płatności Stripe. Pliki stron zostały w repo jako kod
        uśpiony (pages/public/Voucher*.tsx, ConfirmationPage.tsx), ale nie są
        podpięte do routera.
      */}
      <Route path="/b/:tenantSlug/*" element={<ToTenantPage />} />

      {/* Panel personelu (wymaga konta z custom claims) */}
      <Route
        path="/app/*"
        element={
          <StaffRoute>
            <Dashboard />
          </StaffRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
