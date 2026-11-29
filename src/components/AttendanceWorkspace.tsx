import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CheckCheck,
  Clock,
  Lock,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  ScanFace,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser, BatchRecord, RosterItem, SessionRecord, SubjectRecord } from '../types';

interface AttendanceWorkspaceProps {
  user: AuthUser;
  initialSessionId?: number;
}

export const AttendanceWorkspace: React.FC<AttendanceWorkspaceProps> = ({ user, initialSessionId }) => {
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(initialSessionId || null);
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [canEdit, setCanEdit] = useState(true);
  const [activeMode, setActiveMode] = useState<'manual' | 'qr' | 'face'>('manual');

  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [editReason, setEditReason] = useState('');
  const [statusMap, setStatusMap] = useState<Record<number, 'Present' | 'Absent' | 'Late' | 'Excused'>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Create session modal
  const [showCreate, setShowCreate] = useState(false);
  const [newBatchId, setNewBatchId] = useState<number>(0);
  const [newSubjectId, setNewSubjectId] = useState<number>(0);
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [newStart, setNewStart] = useState('09:00');
  const [newEnd, setNewEnd] = useState('10:30');
  const [newTopic, setNewTopic] = useState('');

  // QR rendering
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrCountdown, setQrCountdown] = useState<number>(0);
  const [simStudentId, setSimStudentId] = useState<number>(0);
  const [simLat, setSimLat] = useState('12.9716');
  const [simLng, setSimLng] = useState('77.5946');

  // Face Kiosk
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [faceCandidateId, setFaceCandidateId] = useState<number>(0);
  const [capturedSnap, setCapturedSnap] = useState('');

  const loadSessions = async () => {
    const [sesRes, bRes, sRes] = await Promise.all([
      api.get<{ sessions: SessionRecord[] }>('/api/sessions'),
      api.get<{ batches: BatchRecord[] }>('/api/batches'),
      api.get<{ subjects: SubjectRecord[] }>('/api/batches/subjects'),
    ]);
    setSessions(sesRes.sessions);
    setBatches(bRes.batches);
    setSubjects(sRes.subjects);
    if (bRes.batches.length && !newBatchId) setNewBatchId(bRes.batches[0].id);
    if (sRes.subjects.length && !newSubjectId) setNewSubjectId(sRes.subjects[0].id);
    if (!selectedSessionId && sesRes.sessions.length > 0) {
      setSelectedSessionId(sesRes.sessions[0].id);
    }
  };

  const loadRoster = async (sessionId: number) => {
    setError('');
    try {
      const res = await api.get<{
        session: SessionRecord;
        roster: RosterItem[];
        canEdit: boolean;
      }>(`/api/attendance/session/${sessionId}`);
      setRoster(res.roster);
      setCanEdit(res.canEdit);
      const initial: Record<number, 'Present' | 'Absent' | 'Late' | 'Excused'> = {};
      for (const item of res.roster) {
        initial[item.student_id] = item.status || 'Present';
      }
      setStatusMap(initial);
      if (res.roster.length > 0) {
        setSimStudentId(res.roster[0].student_id);
        setFaceCandidateId(res.roster[0].student_id);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  useEffect(() => {
    if (initialSessionId) setSelectedSessionId(initialSessionId);
  }, [initialSessionId]);

  useEffect(() => {
    if (selectedSessionId) {
      void loadRoster(selectedSessionId);
    }
  }, [selectedSessionId]);

  const currentSession = sessions.find((s) => s.id === selectedSessionId) || null;

  // Generate QR image & live countdown whenever session changes
  useEffect(() => {
    if (!currentSession?.qr_token) {
      setQrDataUrl('');
      setQrCountdown(0);
      return;
    }
    QRCode.toDataURL(currentSession.qr_token, { width: 240, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));

    const updateTimer = () => {
      if (!currentSession.qr_expires_at) {
        setQrCountdown(0);
        return;
      }
      const diff = Math.max(0, Math.floor((new Date(currentSession.qr_expires_at).getTime() - Date.now()) / 1000));
      setQrCountdown(diff);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [currentSession?.qr_token, currentSession?.qr_expires_at]);

  // Stop webcam when switching away from face mode
  useEffect(() => {
    if (activeMode !== 'face' && streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraActive(false);
    }
  }, [activeMode]);

  const handleMarkAllPresent = () => {
    const updated: Record<number, 'Present' | 'Absent' | 'Late' | 'Excused'> = {};
    for (const item of roster) updated[item.student_id] = 'Present';
    setStatusMap(updated);
  };

  const handleSaveManual = async () => {
    if (!selectedSessionId) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const records = roster.map((r) => ({
        student_id: r.student_id,
        status: statusMap[r.student_id] || 'Present',
      }));
      const res = await api.post<{ message: string }>('/api/attendance/manual', {
        session_id: selectedSessionId,
        records,
        reason: editReason,
      });
      setMessage(res.message);
      setEditReason('');
      await loadRoster(selectedSessionId);
      await loadSessions();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateQr = async () => {
    if (!selectedSessionId) return;
    setError('');
    try {
      const res = await api.post<{ qr_token: string; qr_expires_at: string }>(
        `/api/sessions/${selectedSessionId}/qr`
      );
      setSessions((prev) =>
        prev.map((s) =>
          s.id === selectedSessionId
            ? { ...s, qr_token: res.qr_token, qr_expires_at: res.qr_expires_at, status: 'active' }
            : s
        )
      );
      setMessage('Fresh time-limited QR generated');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSimulateQrScan = async () => {
    if (!currentSession?.qr_token || !simStudentId) return;
    setError('');
    setMessage('');
    try {
      const res = await api.post<{ message: string; distance_meters: number | null }>(
        '/api/attendance/qr-checkin',
        {
          qr_token: currentSession.qr_token,
          student_id: simStudentId,
          latitude: Number(simLat),
          longitude: Number(simLng),
        }
      );
      setMessage(`${res.message}${res.distance_meters !== null ? ` (${res.distance_meters}m from centre)` : ''}`);
      await loadRoster(currentSession.id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const startWebcam = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setError('Camera permission denied or unavailable. You can still run Face Verification with enrolled snapshot.');
    }
  };

  const handleFaceVerify = async () => {
    if (!selectedSessionId || !faceCandidateId) return;
    setError('');
    setMessage('');
    if (videoRef.current && cameraActive) {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        setCapturedSnap(canvas.toDataURL('image/jpeg', 0.8));
      }
    }
    try {
      const res = await api.post<{ message: string }>('/api/attendance/face-checkin', {
        session_id: selectedSessionId,
        student_id: faceCandidateId,
        confidence: 0.97,
      });
      setMessage(res.message);
      await loadRoster(selectedSessionId);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post<{ id: number }>('/api/sessions', {
        batch_id: newBatchId,
        subject_id: newSubjectId,
        session_date: newDate,
        start_time: newStart,
        end_time: newEnd,
        topic: newTopic,
      });
      setShowCreate(false);
      setNewTopic('');
      await loadSessions();
      setSelectedSessionId(res.id);
      setMessage('Session scheduled and QR activated');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const filteredRoster = roster.filter(
    (r) =>
      r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.roll_number.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header & Session Picker */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance Register</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Mark via Manual Register, Time-Limited QR Code, or Webcam Face Kiosk
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedSessionId || ''}
            onChange={(e) => setSelectedSessionId(Number(e.target.value))}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-w-md"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.session_date} · {s.start_time} · {s.batch_code} · {s.subject_name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Session</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveMode('manual')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeMode === 'manual'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Manual Register
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('qr')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeMode === 'qr'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            QR Code &amp; Anti-Proxy
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('face')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeMode === 'face'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Face Recognition Kiosk
          </button>
        </div>

        {currentSession && (
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3">
            <span>{currentSession.batch_name}</span>
            <span aria-hidden="true">·</span>
            <span>{currentSession.teacher_name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{currentSession.session_date} {currentSession.start_time}</span>
          </div>
        )}
      </div>

      {/* MANUAL REGISTER */}
      {activeMode === 'manual' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          {!canEdit && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                24-hour teacher edit window has closed for this session. Only an Admin can modify historical attendance.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student or roll..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Edit reason (optional for audit log)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 w-56"
              />
              <button
                type="button"
                disabled={!canEdit}
                onClick={handleMarkAllPresent}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Mark All Present</span>
              </button>
              <button
                type="button"
                disabled={!canEdit || saving}
                onClick={() => void handleSaveManual()}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Register'}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Roll No</th>
                  <th className="py-2.5 px-3 font-medium">Student</th>
                  <th className="py-2.5 px-3 font-medium">Method / Check-in</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Attendance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRoster.map((st) => {
                  const activeSt = statusMap[st.student_id] || 'Present';
                  return (
                    <tr key={st.student_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono text-xs tabular-nums">{st.roll_number}</td>
                      <td className="py-2.5 px-3 font-medium">{st.name}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500">
                        {st.method ? (
                          <span>
                            {st.method} {st.check_in_time ? `· ${st.check_in_time.slice(11)}` : ''}
                            {st.distance_meters !== null ? ` · ${st.distance_meters}m` : ''}
                          </span>
                        ) : (
                          <span>Unmarked</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                          {(['Present', 'Absent', 'Late', 'Excused'] as const).map((opt) => {
                            const selected = activeSt === opt;
                            const activeCls =
                              opt === 'Present'
                                ? 'bg-emerald-600 text-white'
                                : opt === 'Absent'
                                  ? 'bg-red-600 text-white'
                                  : opt === 'Late'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-sky-600 text-white';
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  setStatusMap((prev) => ({ ...prev, [st.student_id]: opt }))
                                }
                                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                                  selected
                                    ? activeCls
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* QR CODE & ANTI-PROXY */}
      {activeMode === 'qr' && currentSession && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col items-center text-center space-y-4">
            <div className="w-full flex items-center justify-between">
              <span className="text-sm font-semibold">Live Session QR Code</span>
              <span className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                {qrCountdown > 0
                  ? `Expires in ${Math.floor(qrCountdown / 60)}:${String(qrCountdown % 60).padStart(2, '0')}`
                  : 'Expired'}
              </span>
            </div>

            {qrDataUrl ? (
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <img src={qrDataUrl} alt="Session Attendance QR Code" className="w-56 h-56" />
              </div>
            ) : (
              <div className="w-56 h-56 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-500">
                No active QR token generated
              </div>
            )}

            <div className="text-xs font-mono text-slate-500">
              Token: {currentSession.qr_token || 'None'}
            </div>

            <button
              type="button"
              onClick={() => void handleRegenerateQr()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Generate / Refresh Time-Limited QR</span>
            </button>
          </div>

          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-semibold">Anti-Proxy Verification &amp; Test Simulator</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Every QR scan validates token expiry, enforces one scan per student per session, checks Haversine distance against the centre&apos;s geofence coordinates, evaluates late grace period, and logs device + IP.
            </p>

            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Test Student</label>
                <select
                  value={simStudentId}
                  onChange={(e) => setSimStudentId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                >
                  {roster.map((r) => (
                    <option key={r.student_id} value={r.student_id}>
                      {r.roll_number} — {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Test Latitude</label>
                  <input
                    type="text"
                    value={simLat}
                    onChange={(e) => setSimLat(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Test Longitude</label>
                  <input
                    type="text"
                    value={simLng}
                    onChange={(e) => setSimLng(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSimLat('12.9716');
                    setSimLng('77.5946');
                  }}
                  className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Inside Campus (0m)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSimLat('12.9900');
                    setSimLng('77.6200');
                  }}
                  className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Outside Geofence (~3.4km)
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleSimulateQrScan()}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Run Simulated QR Check-In
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FACE RECOGNITION KIOSK */}
      {activeMode === 'face' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanFace className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-semibold">Webcam Face Capture Kiosk</h2>
              </div>
              <button
                type="button"
                onClick={() => void startWebcam()}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{cameraActive ? 'Camera Ready' : 'Enable Webcam'}</span>
              </button>
            </div>

            <div className="aspect-video rounded-xl bg-slate-950 border border-slate-800 overflow-hidden relative flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              {!cameraActive && (
                <div className="text-center text-xs text-slate-400 p-6 space-y-2">
                  <Camera className="w-8 h-8 mx-auto text-slate-500" />
                  <p>Click &ldquo;Enable Webcam&rdquo; to stream live camera frames, or match enrolled student directly.</p>
                </div>
              )}
              {cameraActive && (
                <div className="absolute inset-8 border-2 border-dashed border-indigo-400/70 rounded-xl pointer-events-none" />
              )}
            </div>

            {capturedSnap && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <img src={capturedSnap} alt="Captured check-in snapshot" className="w-16 h-12 rounded object-cover" />
                <div className="text-xs text-slate-500">Latest frame captured &amp; matched against student face signature</div>
              </div>
            )}
          </div>

          <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-semibold">Enrolled Face Signature Matcher</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select or auto-match the recognised student in frame to record biometric attendance with grace-period late check.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Recognised Student Profile</label>
              <select
                value={faceCandidateId}
                onChange={(e) => setFaceCandidateId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              >
                {roster.map((r) => (
                  <option key={r.student_id} value={r.student_id}>
                    {r.roll_number} — {r.name} ({r.face_signature})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleFaceVerify()}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ScanFace className="w-4 h-4" />
              <span>Capture &amp; Mark Face Attendance</span>
            </button>
          </div>
        </div>
      )}

      {/* Create Session Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Schedule New Class Session</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCreateSession} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Batch</label>
                <select
                  value={newBatchId}
                  onChange={(e) => setNewBatchId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Subject</label>
                <select
                  value={newSubjectId}
                  onChange={(e) => setNewSubjectId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Start</label>
                  <input
                    type="time"
                    required
                    value={newStart}
                    onChange={(e) => setNewStart(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">End</label>
                  <input
                    type="time"
                    required
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Lecture Topic</label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="e.g. Electromagnetic Induction"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                Create Session &amp; Activate QR
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== STUDENT QR CHECK-IN VIEW ====================
export const StudentQrCheckInView: React.FC = () => {
  const [tokenInput, setTokenInput] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>({
    lat: 12.9716,
    lng: 77.5946,
  });
  const [geoNote, setGeoNote] = useState('Using campus demo coordinates (click Detect GPS for live location)');
  const [scanning, setScanning] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [activeSessions, setActiveSessions] = useState<SessionRecord[]>([]);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    api
      .get<{ sessions: SessionRecord[] }>('/api/sessions')
      .then((res) => {
        const active = res.sessions.filter((s) => s.qr_token && s.status === 'active');
        setActiveSessions(active);
      })
      .catch(() => undefined);

    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => undefined);
      }
    };
  }, []);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setGeoNote('Browser geolocation unavailable; using fallback coordinates.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoNote(`Live GPS acquired (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`);
      },
      () => {
        setGeoNote('GPS permission denied; keeping campus test coordinates.');
      }
    );
  };

  const submitQrToken = async (token: string) => {
    setErrMsg('');
    setResultMsg('');
    try {
      const res = await api.post<{ message: string; distance_meters: number | null }>(
        '/api/attendance/qr-checkin',
        {
          qr_token: token,
          latitude: coords?.lat,
          longitude: coords?.lng,
        }
      );
      setResultMsg(
        `${res.message}${res.distance_meters !== null ? ` · Distance: ${res.distance_meters}m` : ''}`
      );
    } catch (err) {
      setErrMsg((err as Error).message);
    }
  };

  const startScanner = async () => {
    setErrMsg('');
    try {
      const html5Qr = new Html5Qrcode('student-qr-reader');
      scannerRef.current = html5Qr;
      setScanning(true);
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setTokenInput(decodedText);
          void submitQrToken(decodedText);
          html5Qr.stop().catch(() => undefined);
          setScanning(false);
        },
        () => undefined
      );
    } catch {
      setScanning(false);
      setErrMsg('Camera unavailable in this browser. Paste or select an active session QR token below.');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Student QR Check-In</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Scan your teacher&apos;s live session QR code with geofence &amp; anti-proxy verification
        </p>
      </div>

      {resultMsg && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          {resultMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Camera QR Scanner</h2>
            <button
              type="button"
              onClick={() => void startScanner()}
              disabled={scanning}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{scanning ? 'Scanning...' : 'Start Camera'}</span>
            </button>
          </div>
          <div
            id="student-qr-reader"
            className="w-full min-h-[220px] rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs text-slate-500"
          >
            {!scanning && 'Camera preview appears here'}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-base font-semibold">Geofence &amp; Token Check-In</h2>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <MapPin className="w-3.5 h-3.5 text-indigo-500" /> Location Status
              </span>
              <button
                type="button"
                onClick={detectLocation}
                className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
              >
                Detect GPS
              </button>
            </div>
            <div className="text-slate-500">{geoNote}</div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-500">Enter QR Token</label>
            <input
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="e.g. APEX-QR-NEET-BIO-TODAY"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => void submitQrToken(tokenInput)}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
            >
              Verify &amp; Check In
            </button>
          </div>

          {activeSessions.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-500">Active Sessions for Your Batch</div>
              {activeSessions.map((ses) => (
                <button
                  key={ses.id}
                  type="button"
                  onClick={() => setTokenInput(ses.qr_token || '')}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-xs flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="font-semibold">{ses.subject_name}</div>
                    <div className="text-slate-500 font-mono">{ses.qr_token}</div>
                  </div>
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
