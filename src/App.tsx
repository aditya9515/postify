import { Navigate, Route, Routes } from 'react-router-dom'
import {
  AppLayout,
  ConnectionsPage,
  CyclesPage,
  DashboardPage,
  DraftEditorPage,
  HighlightsPage,
  HistoryPage,
  SettingsPage,
} from '@/pages/app-pages'
import { LandingPage } from '@/pages/landing'
import { LoginPage } from '@/pages/login'

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<Navigate to="/app/connections" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="connections" element={<ConnectionsPage />} />
        <Route path="cycles" element={<CyclesPage />} />
        <Route path="highlights" element={<HighlightsPage />} />
        <Route path="editor" element={<DraftEditorPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
