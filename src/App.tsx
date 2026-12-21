import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ConfirmProvider } from './components/ui/ConfirmDialog';
import { ToastProvider } from './components/ui/Toast';
import { useDisplayCurrency } from './lib/currency';
import AccountDetailPage from './pages/AccountDetailPage';
import AccountsPage from './pages/AccountsPage';
import CashPage from './pages/CashPage';
import DashboardPage from './pages/DashboardPage';
import ImportPage from './pages/ImportPage';
import SettingsPage from './pages/SettingsPage';

export function App() {
  // Subscribe at the root so every page, sheet and portal re-renders in place
  // when the display currency changes; page state and route filters are kept.
  const currency = useDisplayCurrency();

  useEffect(() => {
    document.documentElement.dataset.displayCurrency = currency.code;
  }, [currency.code]);

  return (
    <div data-display-currency={currency.code} className="min-h-screen">
      <ToastProvider>
        <ConfirmProvider>
          <HashRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/accounts" element={<AccountsPage />} />
                <Route path="/accounts/:id" element={<AccountDetailPage />} />
                <Route path="/cash" element={<CashPage />} />
                <Route path="/import" element={<ImportPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </HashRouter>
        </ConfirmProvider>
      </ToastProvider>
    </div>
  );
}

export default App;
