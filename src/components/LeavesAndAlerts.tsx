import React, { useEffect, useState } from 'react';
import { Bell, Check, Mail, MessageSquare, Send, X } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser, LeaveRecord, NotificationRecord } from '../types';

export const LeavesView: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [filter, setFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadLeaves = async () => {
    const res = await api.get<{ leaves: LeaveRecord[] }>('/api/leaves');
    setLeaves(res.leaves);
  };

  useEffect(() => {
    void loadLeaves();
  }, []);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post('/api/leaves', { start_date: startDate, end_date: endDate, reason });
      setReason('');
      setMsg('Leave request submitted for review');
      await loadLeaves();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const reviewLeave = async (id: number, status: 'Approved' | 'Rejected') => {
    setErr('');
    setMsg('');
    try {
      const res = await api.put<{ message: string }>(`/api/leaves/${id}/review`, {
        status,
        review_note: status === 'Approved' ? 'Approved — classes marked Excused' : 'Declined by faculty',
      });
      setMsg(res.message);
      await loadLeaves();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const filtered = leaves.filter((l) => filter === 'All' || l.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Leave Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Submit absence requests · Approved leaves automatically mark matching sessions as Excused
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
          {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {(user.role === 'student' || user.role === 'parent') && (
        <form
          onSubmit={submitLeave}
          className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <h2 className="text-base font-semibold">Apply for Leave</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">From Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">To Date</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason</label>
              <input
                type="text"
                required
                placeholder="Medical / Family event / Olympiad"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Submit Leave Request
          </button>
        </form>
      )}

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4 font-medium">Student</th>
                <th className="py-3 px-4 font-medium">Dates</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium">Status</th>
                {(user.role === 'admin' || user.role === 'teacher') && (
                  <th className="py-3 px-4 font-medium text-right">Review</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((lv) => (
                <tr key={lv.id}>
                  <td className="py-3 px-4">
                    <div className="font-medium">{lv.student_name}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono">{lv.roll_number}</span> · {lv.batch_name}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">
                    {lv.start_date} → {lv.end_date}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                    <div>{lv.reason}</div>
                    {lv.review_note && <div className="text-slate-400 mt-0.5">Note: {lv.review_note}</div>}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    <span
                      className={
                        lv.status === 'Approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : lv.status === 'Rejected'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {lv.status}
                    </span>
                  </td>
                  {(user.role === 'admin' || user.role === 'teacher') && (
                    <td className="py-3 px-4 text-right">
                      {lv.status === 'Pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void reviewLeave(lv.id, 'Approved')}
                            className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void reviewLeave(lv.id, 'Rejected')}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {lv.reviewer_name ? `By ${lv.reviewer_name}` : 'Reviewed'}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ==================== PARENT ALERTS / NOTIFICATIONS VIEW ====================
export const NotificationsView: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [channelFilter, setChannelFilter] = useState<'all' | 'email' | 'sms' | 'whatsapp'>('all');
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);

  const loadNotifications = async () => {
    const res = await api.get<{ notifications: NotificationRecord[] }>('/api/notifications');
    setItems(res.notifications);
  };

  useEffect(() => {
    void loadNotifications();
  }, []);

  const triggerWeeklyBlast = async () => {
    setSending(true);
    setMsg('');
    try {
      const res = await api.post<{ message: string }>('/api/notifications/weekly-summary');
      setMsg(res.message);
      await loadNotifications();
    } finally {
      setSending(false);
    }
  };

  const filtered = items.filter((n) => channelFilter === 'all' || n.channel === channelFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Parent Alert Center</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Automated absence, low-attendance (&lt;75%), leave update, and weekly summary notifications
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['all', 'email', 'sms', 'whatsapp'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                  channelFilter === ch
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          {user.role === 'admin' && (
            <button
              type="button"
              disabled={sending}
              onClick={() => void triggerWeeklyBlast()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Sending...' : 'Send Weekly Summary'}</span>
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No notifications recorded yet.</div>
        ) : (
          filtered.map((n) => (
            <div key={n.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {n.channel === 'email' ? (
                    <Mail className="w-3.5 h-3.5 text-indigo-500" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  <span className="uppercase font-semibold">{n.channel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{n.event_type.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{n.recipient}</span>
                </div>
                <div className="text-sm font-semibold">{n.subject}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.message}</p>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <div className="text-xs font-mono text-slate-400 tabular-nums">{n.created_at}</div>
                <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <Bell className="w-3 h-3" /> {n.delivery_mode} · {n.status}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
