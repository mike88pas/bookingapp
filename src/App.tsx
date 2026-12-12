import { Routes, Route, Navigate } from 'react-router-dom';
import { SlugTenantSite } from './pages/public/TenantSite';
import { Dashboard } from './pages/app/Dashboard';
import { Login } from './pages/auth/Login';
import { StaffRoute } from './components/guards/StaffRoute';
import { HomePage } from './pages/public/HomePage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<Login />} />

      {/*
        Publiczne strony salonu: katalog usług i kroki rezerwacji. Trasy są
        zdefiniowane względnie w `TenantSite` — docelowo ten sam zestaw będzie
        zamontowany także bez `/b/:slug`, z salonem rozpoznanym po hoście.

        WYŁĄCZONE (zasada twarda 8, Icebox): zakup i realizacja voucherów oraz
        strona powrotu z płatności Stripe. Pliki stron zostały w repo jako kod
        uśpiony (pages/public/Voucher*.tsx, ConfirmationPage.tsx), ale nie są
        podpięte do routera; ich stare adresy prowadzą na stronę salonu.
      */}
      <Route path="/b/:tenantSlug/*" element={<SlugTenantSite />} />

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
