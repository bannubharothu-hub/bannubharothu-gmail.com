import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { OpeningIntroOverlay } from './components/PremiumIntroReel';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardLayout } from './components/DashboardLayout';
import { OverviewPage } from './pages/OverviewPage';
import { BillingPage } from './pages/BillingPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { BusinessPlanPage } from './pages/BusinessPlanPage';
import { InventoryPage } from './pages/InventoryPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { MarketingPage } from './pages/MarketingPage';
import { CrmPage } from './pages/CrmPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
import { RemindersPage } from './pages/RemindersPage';
import { SettingsPage } from './pages/SettingsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { CommunicationsPage } from './pages/CommunicationsPage';
import { SubscriptionPage } from './pages/SubscriptionPage';
import { AdminPage } from './pages/AdminPage';
import { AiInsightsPage } from './pages/AiInsightsPage';
import { OperationsPage } from './pages/OperationsPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { SupportPage } from './pages/SupportPage';
import { PublicInfoPage } from './pages/PublicInfoPage';

function ProtectedRoute({ children }: { children: React.ReactElement }) {
  const { user } = useApp();
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AppRoutes() {
  const { user } = useApp();
  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <LandingPage />} />
      <Route path="/pricing" element={<PublicInfoPage kind="pricing" />} />
      <Route path="/features" element={<PublicInfoPage kind="features" />} />
      <Route path="/about" element={<PublicInfoPage kind="about" />} />
      <Route path="/contact" element={<PublicInfoPage kind="contact" />} />
      <Route path="/faq" element={<PublicInfoPage kind="faq" />} />
      <Route path="/privacy" element={<PublicInfoPage kind="privacy" />} />
      <Route path="/terms" element={<PublicInfoPage kind="terms" />} />
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <AuthPage mode="login" />} />
      <Route path="/register" element={user ? <Navigate to="/onboarding" replace /> : <AuthPage mode="register" />} />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<OverviewPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/business-plan" element={<BusinessPlanPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/expenses" element={<ExpensesPage />} />
        <Route path="/marketing" element={<MarketingPage />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/assistant" element={<AssistantPage />} />
        <Route path="/reminders" element={<RemindersPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/communications" element={<CommunicationsPage />} />
        <Route path="/subscription" element={<SubscriptionPage />} />
        <Route path="/ai-insights" element={<AiInsightsPage />} />
        <Route path="/operations" element={<OperationsPage />} />
        <Route path="/integrations" element={<IntegrationsPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function GlobalIntroGate() {
  const [open, setOpen] = useState(true);
  return <OpeningIntroOverlay open={open} onClose={() => setOpen(false)} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <GlobalIntroGate />
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
