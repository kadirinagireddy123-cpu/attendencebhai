import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Mail, Moon, Sun, UserCheck } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { AuthUser } from '../types';

interface LoginViewProps {
  onLogin: (user: AuthUser) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const DEMO_ACCOUNTS = [
  {
    roleLabel: 'Centre Admin',
    name: 'Dr. Rajeshwar Rao',
    email: 'admin@apexacademy.edu',
    pass: 'Admin@123',
    scope: 'Full control, settings, reports, CSV import',
  },
  {
    roleLabel: 'Faculty Teacher',
    name: 'Prof. Ananya Sharma',
    email: 'ananya.sharma@apexacademy.edu',
    pass: 'Teacher@123',
    scope: 'Physics sessions, QR & Face kiosk, 24h register',
  },
  {
    roleLabel: 'Student',
    name: 'Aarav Patel (N27-001)',
    email: 'aarav.patel@student.apexacademy.edu',
    pass: 'Student@123',
    scope: 'QR check-in, heatmap, subject stats, leaves',
  },
  {
    roleLabel: 'Parent',
    name: 'Suresh Patel',
    email: 'suresh.patel@parent.apexacademy.edu',
    pass: 'Parent@123',
    scope: 'Read-only ward monitor, alerts, leave request',
  },
];

export const LoginView: React.FC<LoginViewProps> = ({ onLogin, isDark, onToggleTheme }) => {
  const [email, setEmail] = useState('admin@apexacademy.edu');
  const [password, setPassword] = useState('Admin@123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Password reset modal state
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [demoCodeShown, setDemoCodeShown] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStatus, setResetStatus] = useState('');

  const submitLogin = async (targetEmail: string, targetPass: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.post<{ token: string; user: AuthUser }>('/api/auth/login', {
        email: targetEmail,
        password: targetPass,
      });
      setAuthToken(res.token);
      onLogin(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitLogin(email, password);
  };

  const handleRequestReset = async () => {
    setResetStatus('');
    try {
      const res = await api.post<{ message: string; demoResetCode?: string }>('/api/auth/request-reset', {
        email: resetEmail,
      });
      setResetStatus(res.message);
      if (res.demoResetCode) {
        setDemoCodeShown(res.demoResetCode);
      }
    } catch (err) {
      setResetStatus((err as Error).message);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetStatus('');
    try {
      const res = await api.post<{ message: string }>('/api/auth/confirm-reset', {
        email: resetEmail,
        resetCode,
        newPassword,
      });
      setResetStatus(res.message);
      setTimeout(() => {
        setShowReset(false);
        setEmail(resetEmail);
        setPassword(newPassword);
      }, 1000);
    } catch (err) {
      setResetStatus((err as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Left Architectural Showcase */}
      <div className="lg:w-1/2 relative bg-slate-900 text-white flex flex-col justify-between p-8 lg:p-12 overflow-hidden min-h-[300px] lg:min-h-screen">
        <img
          src="/src/assets/images/login_campus_hero_1795957367095.jpg"
          alt="Apex Scholars Coaching Centre Study Hall"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/35" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center">
              <UserCheck className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight">Apex Scholars Attendance</span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-white"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-5 mt-12 lg:mt-0">
          <p className="text-xs font-medium tracking-wider uppercase text-indigo-300">
            Coaching Centre Operations Suite
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
            Smart Attendance Monitoring System for Coaching Centres
          </h1>
          <p className="text-sm lg:text-base text-slate-300 leading-relaxed">
            Multi-batch attendance registers, time-limited QR &amp; geofenced check-ins, webcam face kiosk, automated parent alerts, and compliance analytics.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs">
            <div>
              <div className="text-xl font-bold tabular-nums text-white">4 Batches</div>
              <div className="text-slate-300 mt-0.5">40 Seeded Students</div>
            </div>
            <div>
              <div className="text-xl font-bold tabular-nums text-white">30 Days</div>
              <div className="text-slate-300 mt-0.5">Historical Sessions</div>
            </div>
            <div>
              <div className="text-xl font-bold tabular-nums text-white">4 Roles</div>
              <div className="text-slate-300 mt-0.5">RBAC Protected</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In & Demo Roles Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-7">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Sign in to your portal</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Enter your institute credentials or pick a seeded demo account below.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="name@apexacademy.edu"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setShowReset(true);
                  }}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Quick Demo Logins (1-Click)
              </span>
              <span className="text-xs text-slate-400 font-mono">Seeded SQLite Data</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    void submitLogin(acc.email, acc.pass);
                  }}
                  className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {acc.roleLabel}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-sm font-medium mt-0.5 truncate">{acc.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                    {acc.scope}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Password Reset Modal */}
      {showReset && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-semibold">Reset Password</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReset(false)}
                className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            {resetStatus && (
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
                {resetStatus}
                {demoCodeShown && (
                  <div className="mt-1 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                    Demo Reset Code: {demoCodeShown}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Account email"
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => void handleRequestReset()}
                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-700 text-white whitespace-nowrap shrink-0"
                >
                  Send Code
                </button>
              </div>

              <form onSubmit={handleConfirmReset} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6-digit reset code"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="w-full py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
                >
                  Confirm Password Reset
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
