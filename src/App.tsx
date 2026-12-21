import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ConfirmProvider } from './components/ui/ConfirmDialog';
import { ToastProvider } from './components/ui/Toast';
import { ensureDailyFxRate, useDisplayCurrency } from './lib/currency';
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

  // Refresh the CNY reference rate at most once per local day (auto mode only).
  // Hourly tick + window focus catch day rollover while the app stays open.
  useEffect(() => {
    const tick = () => {
      void ensureDailyFxRate();
    };
    tick();
    const id = window.setInterval(tick, 60 * 60 * 1000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', tick);
    };
  }, []);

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
