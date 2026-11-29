import { useEffect, useState } from 'react';
import { api, setAuthToken } from './lib/api';
import type { AuthUser } from './types';
import { LoginView } from './components/LoginView';
import { Layout, type NavTab } from './components/Layout';
import { Dashboards } from './components/Dashboards';
import { AttendanceWorkspace, StudentQrCheckInView } from './components/AttendanceWorkspace';
import { BatchesView, StudentsView } from './components/StudentsAndBatches';
import { LeavesView, NotificationsView } from './components/LeavesAndAlerts';
import { AuditLogsView, ReportsView } from './components/ReportsAndAudit';
import { SettingsView } from './components/SettingsView';
import { ProjectDocsView } from './components/ProjectDocsView';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [focusSessionId, setFocusSessionId] = useState<number | undefined>(undefined);
  const [isDark, setIsDark] = useState(false);
  const [centreName, setCentreName] = useState('Apex Scholars Coaching Centre');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    if (!user) return;
    api
      .get<{ settings: Record<string, string> }>('/api/settings')
      .then((res) => {
        if (res.settings.centre_name) setCentreName(res.settings.centre_name);
      })
      .catch(() => undefined);
  }, [user]);

  const handleLogin = (loggedInUser: AuthUser) => {
    setUser(loggedInUser);
    setActiveTab('dashboard');
    setFocusSessionId(undefined);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setActiveTab('dashboard');
  };

  const handleNavigate = (tab: NavTab, sessionId?: number) => {
    setFocusSessionId(sessionId);
    setActiveTab(tab);
  };

  if (!user) {
    return (
      <LoginView
        onLogin={handleLogin}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

  return (
    <Layout
      user={user}
      activeTab={activeTab}
      onSelectTab={(tab) => handleNavigate(tab)}
      onLogout={handleLogout}
      isDark={isDark}
      onToggleTheme={() => setIsDark((d) => !d)}
      centreName={centreName}
    >
      {activeTab === 'dashboard' && (
        <Dashboards user={user} isDark={isDark} onNavigate={handleNavigate} />
      )}
      {activeTab === 'attendance' && (user.role === 'admin' || user.role === 'teacher') && (
        <AttendanceWorkspace user={user} initialSessionId={focusSessionId} />
      )}
      {activeTab === 'qr-checkin' && user.role === 'student' && <StudentQrCheckInView />}
      {activeTab === 'students' && (user.role === 'admin' || user.role === 'teacher') && (
        <StudentsView user={user} />
      )}
      {activeTab === 'batches' && (user.role === 'admin' || user.role === 'teacher') && (
        <BatchesView user={user} />
      )}
      {activeTab === 'leaves' && <LeavesView user={user} />}
      {activeTab === 'notifications' && <NotificationsView user={user} />}
      {activeTab === 'reports' && (user.role === 'admin' || user.role === 'teacher') && (
        <ReportsView centreName={centreName} />
      )}
      {activeTab === 'audit' && (user.role === 'admin' || user.role === 'teacher') && (
        <AuditLogsView />
      )}
      {activeTab === 'settings' && user.role === 'admin' && (
        <SettingsView onSettingsUpdated={setCentreName} />
      )}
      {activeTab === 'docs' && <ProjectDocsView />}
    </Layout>
  );
}
