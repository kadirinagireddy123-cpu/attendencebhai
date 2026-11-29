import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, History } from 'lucide-react';
import { api, downloadCsvReport } from '../lib/api';
import { exportReportToExcel, exportReportToPdf } from '../lib/exportUtils';
import type { AuditLogRecord, BatchRecord, ReportRow, SubjectRecord } from '../types';

export const ReportsView: React.FC<{ centreName: string }> = ({ centreName }) => {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);

  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(thirtyDaysAgo);
  const [endDate, setEndDate] = useState(today);
  const [batchId, setBatchId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [loading, setLoading] = useState(true);

  const buildQueryString = () => {
    const qs = new URLSearchParams();
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    if (batchId) qs.set('batchId', batchId);
    if (subjectId) qs.set('subjectId', subjectId);
    return `?${qs.toString()}`;
  };

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ report: ReportRow[] }>(`/api/reports/summary${buildQueryString()}`);
      setRows(res.report);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      api.get<{ batches: BatchRecord[] }>('/api/batches'),
      api.get<{ subjects: SubjectRecord[] }>('/api/batches/subjects'),
    ]).then(([bRes, sRes]) => {
      setBatches(bRes.batches);
      setSubjects(sRes.subjects);
    });
  }, []);

  useEffect(() => {
    void fetchReport();
  }, [startDate, endDate, batchId, subjectId]);

  const applyRangePreset = (days: number) => {
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    setStartDate(start);
    setEndDate(end);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance Reports &amp; Exports</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Filter daily, weekly, monthly, or custom date ranges and export to PDF, Excel, or CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportReportToPdf(rows, `${startDate} to ${endDate}`, centreName)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-red-500" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel(rows, `Attendance_${startDate}_${endDate}`)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void downloadCsvReport(buildQueryString())}
            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => applyRangePreset(0)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => applyRangePreset(7)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => applyRangePreset(30)}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
          >
            Monthly
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">From</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">To</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Batch</label>
          <select
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Subject</label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Report Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4 font-medium">Roll No</th>
                <th className="py-3 px-4 font-medium">Student</th>
                <th className="py-3 px-4 font-medium">Batch</th>
                <th className="py-3 px-4 font-medium text-right">Sessions</th>
                <th className="py-3 px-4 font-medium text-right">Present</th>
                <th className="py-3 px-4 font-medium text-right">Late</th>
                <th className="py-3 px-4 font-medium text-right">Excused</th>
                <th className="py-3 px-4 font-medium text-right">Absent</th>
                <th className="py-3 px-4 font-medium text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Generating report...
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.student_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{r.roll_number}</td>
                    <td className="py-2.5 px-4 font-medium">{r.student_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{r.batch_name}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.total_sessions}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {r.present}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {r.late}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400">
                      {r.excused}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {r.absent}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        r.percentage < 75
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {r.percentage}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ==================== AUDIT LOGS VIEW ====================
export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);

  useEffect(() => {
    api
      .get<{ logs: AuditLogRecord[] }>('/api/audit-logs')
      .then((res) => setLogs(res.logs))
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Attendance Audit Trail</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Immutable log of all attendance edits · Teachers may edit within 24h; Admins any time
        </p>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium">Modified By</th>
                <th className="py-3 px-4 font-medium">Student &amp; Session</th>
                <th className="py-3 px-4 font-medium">Change</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium text-right">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <History className="w-5 h-5 mx-auto mb-1" /> No audit entries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500">{l.created_at}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-xs">{l.actor_name}</div>
                      <div className="text-[11px] text-slate-400 capitalize">{l.actor_role}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium">
                        {l.student_name} <span className="font-mono text-slate-400">({l.roll_number})</span>
                      </div>
                      <div className="text-slate-500">
                        {l.subject_name} · {l.batch_name} · {l.session_date}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono">
                      <span className="text-slate-400">{l.old_status || 'Unmarked'}</span> →{' '}
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">{l.new_status}</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{l.reason}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-400">{l.ip_address}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
