import React, { useEffect, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  QrCode,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser } from '../types';
import type { NavTab } from './Layout';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

interface DashboardsProps {
  user: AuthUser;
  isDark: boolean;
  onNavigate: (tab: NavTab, sessionId?: number) => void;
}

interface AdminDashboardData {
  role: 'admin';
  kpis: {
    totalStudents: number;
    todayAttendancePct: number;
    totalBatches: number;
    totalTeachers: number;
    pendingLeaves: number;
    belowThresholdCount: number;
    threshold: number;
  };
  batchStats: Array<{ id: number; name: string; code: string; percentage: number; total_marks: number }>;
  trend: Array<{ date: string; percentage: number }>;
  lowAttendanceList: Array<{
    id: number;
    roll_number: string;
    name: string;
    batch_name: string;
    parent_name: string;
    stats: { percentage: number; absent: number; total: number };
  }>;
  teacherActivity: Array<{
    id: number;
    session_date: string;
    start_time: string;
    topic: string;
    status: string;
    batch_name: string;
    subject_name: string;
    teacher_name: string;
    marked_count: number;
  }>;
}

interface TeacherDashboardData {
  role: 'teacher';
  todayClasses: Array<{
    id: number;
    batch_name: string;
    batch_code: string;
    room: string;
    subject_name: string;
    start_time: string;
    end_time: string;
    topic: string;
    status: string;
    total_students: number;
    attended_count: number;
    marked_count: number;
  }>;
  myBatches: Array<{
    id: number;
    name: string;
    code: string;
    timing: string;
    student_count: number;
    percentage: number;
  }>;
  pendingLeaves: number;
}

interface StudentDashboardData {
  role: 'student' | 'parent';
  children: Array<{
    id: number;
    roll_number: string;
    name: string;
    batch_name: string;
    batch_code: string;
    timing: string;
  }>;
  threshold: number;
}

interface StudentDetailPayload {
  student: {
    id: number;
    name: string;
    roll_number: string;
    batch_name: string;
    timing: string;
    parent_name: string;
  };
  summary: {
    total: number;
    present: number;
    late: number;
    excused: number;
    absent: number;
    percentage: number;
  };
  subjectBreakdown: Array<{
    subject_id: number;
    subject_name: string;
    subject_code: string;
    color_hex: string;
    total: number;
    attended: number;
    percentage: number;
  }>;
  calendar: Array<{ date: string; statuses: string[] }>;
  records: Array<{
    id: number;
    status: string;
    check_in_time: string | null;
    method: string;
    session_date: string;
    start_time: string;
    subject_name: string;
    topic: string;
  }>;
}

export const Dashboards: React.FC<DashboardsProps> = ({ user, isDark, onNavigate }) => {
  const [data, setData] = useState<AdminDashboardData | TeacherDashboardData | StudentDashboardData | null>(null);
  const [selectedChildId, setSelectedChildId] = useState<number | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [alertFeedback, setAlertFeedback] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .get<AdminDashboardData | TeacherDashboardData | StudentDashboardData>('/api/dashboard')
      .then((res) => {
        if (!active) return;
        setData(res);
        if ((res.role === 'student' || res.role === 'parent') && res.children.length > 0) {
          setSelectedChildId(res.children[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  useEffect(() => {
    if (!selectedChildId) return;
    let active = true;
    api
      .get<StudentDetailPayload>(`/api/attendance/student/${selectedChildId}`)
      .then((res) => {
        if (active) setStudentDetail(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedChildId]);

  const sendParentAlert = async (studentId: number, studentName: string) => {
    setAlertFeedback('');
    try {
      const res = await api.post<{ message: string }>('/api/notifications/alert-student', {
        student_id: studentId,
      });
      setAlertFeedback(`${res.message} (${studentName})`);
    } catch (err) {
      setAlertFeedback((err as Error).message);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  // ==================== ADMIN DASHBOARD ====================
  if (data.role === 'admin') {
    const barChartData = {
      labels: data.batchStats.map((b) => b.code),
      datasets: [
        {
          label: 'Attendance %',
          data: data.batchStats.map((b) => b.percentage),
          backgroundColor: '#4f46e5',
          borderRadius: 6,
          maxBarThickness: 42,
        },
      ],
    };

    const lineChartData = {
      labels: data.trend.map((d) => d.date.slice(5)),
      datasets: [
        {
          label: 'Daily Attendance %',
          data: data.trend.map((d) => d.percentage),
          borderColor: '#0d9488',
          backgroundColor: 'rgba(13, 148, 136, 0.12)',
          fill: true,
          tension: 0.35,
          pointRadius: 3,
        },
      ],
    };

    const chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, grid: { color: gridColor }, ticks: { color: tickColor } },
        x: { grid: { display: false }, ticks: { color: tickColor } },
      },
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Centre Overview</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Live attendance across {data.kpis.totalBatches} batches · Threshold set at {data.kpis.threshold}%
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Attendance Register
            </button>
          </div>
        </div>

        {alertFeedback && (
          <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
            <span>{alertFeedback}</span>
            <button type="button" onClick={() => setAlertFeedback('')} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {/* 4 KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Total Enrolled Students</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold tabular-nums mt-2">{data.kpis.totalStudents}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Across {data.kpis.totalBatches} active batches
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Today&apos;s Attendance</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold tabular-nums mt-2">{data.kpis.todayAttendancePct}%</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Includes Present, Late &amp; Excused
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Below {data.kpis.threshold}% Watchlist</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold tabular-nums mt-2">{data.kpis.belowThresholdCount}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Students requiring parent follow-up
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Pending Leave Requests</span>
              <Calendar className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-bold tabular-nums mt-2">{data.kpis.pendingLeaves}</div>
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline mt-1 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Review requests</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">Batch-Wise Attendance Comparison</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">30-day cumulative percentage by batch</p>
              </div>
            </div>
            <div className="h-64">
              <Bar data={barChartData} options={chartOptions} />
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">14-Day Attendance Trend</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Daily institute-wide attendance rate</p>
              </div>
            </div>
            <div className="h-64">
              <Line data={lineChartData} options={chartOptions} />
            </div>
          </div>
        </div>

        {/* Low Attendance & Teacher Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">Low-Attendance Watchlist (&lt;{data.kpis.threshold}%)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Trigger instant email &amp; SMS alerts to parents
                </p>
              </div>
            </div>

            {data.lowAttendanceList.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                All students are currently above the {data.kpis.threshold}% attendance threshold.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                      <th className="py-2 pr-3 font-medium">Student</th>
                      <th className="py-2 px-3 font-medium">Batch</th>
                      <th className="py-2 px-3 font-medium text-right">Rate</th>
                      <th className="py-2 pl-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.lowAttendanceList.slice(0, 6).map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium">{st.name}</div>
                          <div className="text-xs font-mono text-slate-500">{st.roll_number}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300">{st.batch_name}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-red-600 dark:text-red-400 tabular-nums">
                          {st.stats.percentage}%
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => void sendParentAlert(st.id, st.name)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            <BellRing className="w-3 h-3 text-amber-500" />
                            <span>Notify Parent</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">Recent Faculty Session Activity</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Latest scheduled and completed classes</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Class / Topic</th>
                    <th className="py-2 px-3 font-medium">Faculty</th>
                    <th className="py-2 px-3 font-medium text-right">Date</th>
                    <th className="py-2 pl-3 font-medium text-right">Marked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.teacherActivity.map((act) => (
                    <tr key={act.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{act.subject_name} · {act.batch_name}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">{act.topic || 'Scheduled lecture'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300">{act.teacher_name}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums">{act.session_date}</td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums">{act.marked_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== TEACHER DASHBOARD ====================
  if (data.role === 'teacher') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Faculty Workspace</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Today&apos;s classes, quick attendance marking, and batch statistics
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Schedule / Mark Session
          </button>
        </div>

        {/* Today's Classes */}
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Today&apos;s Scheduled Classes</h2>
            <span className="text-xs font-mono text-slate-500">{new Date().toISOString().slice(0, 10)}</span>
          </div>

          {data.todayClasses.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm text-slate-500">No classes scheduled for you today yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Create Today&apos;s Session
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.todayClasses.map((cls) => (
                <div
                  key={cls.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>{cls.batch_name} · {cls.room}</span>
                      <span className="font-mono tabular-nums">{cls.start_time} – {cls.end_time}</span>
                    </div>
                    <h3 className="text-base font-semibold mt-1">{cls.subject_name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{cls.topic || 'Regular lecture'}</p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {cls.attended_count}/{cls.total_students} attended ({cls.marked_count} marked)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('attendance', cls.id)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Mark / QR</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Batches + Pending Leaves */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold mb-4">My Batch Statistics</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Batch</th>
                    <th className="py-2 px-3 font-medium">Timing</th>
                    <th className="py-2 px-3 font-medium text-right">Students</th>
                    <th className="py-2 pl-3 font-medium text-right">Avg Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.myBatches.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 pr-3 font-medium">
                        {b.name} <span className="text-xs font-mono text-slate-400">({b.code})</span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500">{b.timing}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{b.student_count}</td>
                      <td className="py-3 pl-3 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {b.percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <BookOpen className="w-5 h-5 text-indigo-500 mb-3" />
              <h2 className="text-base font-semibold">Pending Leave Requests</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Student absence requests awaiting your approval. Approved leaves auto-mark as Excused.
              </p>
              <div className="text-3xl font-bold tabular-nums mt-4">{data.pendingLeaves}</div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="mt-4 w-full py-2 px-4 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              Review Leave Queue
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STUDENT / PARENT DASHBOARD ====================
  const doughnutData = studentDetail
    ? {
        labels: ['Present', 'Late', 'Excused', 'Absent'],
        datasets: [
          {
            data: [
              studentDetail.summary.present,
              studentDetail.summary.late,
              studentDetail.summary.excused,
              studentDetail.summary.absent,
            ],
            backgroundColor: ['#16a34a', '#d97706', '#0284c7', '#dc2626'],
            borderWidth: 0,
          },
        ],
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {user.role === 'parent' ? 'Parent Ward Monitor' : 'My Attendance Overview'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Subject-wise breakdown, 30-day calendar heatmap, and check-in history
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {data.children.length > 1 && (
            <select
              value={selectedChildId || ''}
              onChange={(e) => setSelectedChildId(Number(e.target.value))}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              {data.children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.roll_number})
                </option>
              ))}
            </select>
          )}
          {user.role === 'student' && (
            <button
              type="button"
              onClick={() => onNavigate('qr-checkin')}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              <span>Scan QR Check-In</span>
            </button>
          )}
        </div>
      </div>

      {studentDetail && (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Overall Attendance</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-1.5 ${
                  studentDetail.summary.percentage >= data.threshold
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {studentDetail.summary.percentage}%
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Target: {data.threshold}% · {studentDetail.student.batch_name}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Present + Late</div>
              <div className="text-2xl font-bold tabular-nums mt-1.5">
                {studentDetail.summary.present} + {studentDetail.summary.late}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Out of {studentDetail.summary.total} sessions
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Excused (Leave)</div>
              <div className="text-2xl font-bold tabular-nums mt-1.5 text-sky-600 dark:text-sky-400">
                {studentDetail.summary.excused}
              </div>
              <div className="text-xs text-slate-500 mt-1">Approved medical/academic leaves</div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Absences</div>
              <div className="text-2xl font-bold tabular-nums mt-1.5 text-red-600 dark:text-red-400">
                {studentDetail.summary.absent}
              </div>
              <div className="text-xs text-slate-500 mt-1">Unexcused missed classes</div>
            </div>
          </div>

          {/* Subject Breakdown + Doughnut + Calendar Heatmap */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h2 className="text-base font-semibold">Subject-Wise Percentage</h2>
              <div className="space-y-3.5">
                {studentDetail.subjectBreakdown.map((sub) => (
                  <div key={sub.subject_id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">
                        {sub.subject_name}{' '}
                        <span className="text-xs font-mono text-slate-400">({sub.subject_code})</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums">
                        {sub.attended}/{sub.total} · <strong>{sub.percentage}%</strong>
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${sub.percentage}%`,
                          backgroundColor: sub.percentage >= data.threshold ? sub.color_hex : '#dc2626',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold mb-4">Attendance Distribution</h2>
              <div className="h-52 flex items-center justify-center">
                {doughnutData && (
                  <Doughnut
                    data={doughnutData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: {
                          position: 'bottom',
                          labels: { color: tickColor, boxWidth: 12, font: { size: 11 } },
                        },
                      },
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* 30-Day Calendar Heatmap */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">30-Day Attendance Calendar Heatmap</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily snapshot across all scheduled subjects
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Present
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-amber-500 inline-block" /> Late
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-sky-500 inline-block" /> Excused
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-red-500 inline-block" /> Absent
                </span>
              </div>
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
              {studentDetail.calendar
                .slice()
                .reverse()
                .map((day) => {
                  const hasAbsent = day.statuses.includes('Absent');
                  const hasLate = day.statuses.includes('Late');
                  const hasExcused = day.statuses.includes('Excused');
                  const colorCls = hasAbsent
                    ? 'bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-300'
                    : hasLate
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                      : hasExcused
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300';

                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.statuses.join(', ')}`}
                      className={`p-2 rounded-lg border text-center ${colorCls}`}
                    >
                      <div className="text-[11px] font-mono tabular-nums">{day.date.slice(5)}</div>
                      <div className="text-[10px] font-semibold mt-0.5 truncate">
                        {hasAbsent ? 'Absent' : hasLate ? 'Late' : hasExcused ? 'Excused' : 'Present'}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Recent Session Log */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold mb-4">Recent Attendance Log</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Date &amp; Time</th>
                    <th className="py-2 px-3 font-medium">Subject</th>
                    <th className="py-2 px-3 font-medium">Method</th>
                    <th className="py-2 pl-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {studentDetail.records.slice(0, 12).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs tabular-nums">
                        {r.session_date} · {r.start_time}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">{r.subject_name}</div>
                        <div className="text-xs text-slate-500">{r.topic}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs capitalize text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {r.method}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-right font-semibold text-xs">
                        <span
                          className={
                            r.status === 'Present'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : r.status === 'Late'
                                ? 'text-amber-600 dark:text-amber-400'
                                : r.status === 'Excused'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
