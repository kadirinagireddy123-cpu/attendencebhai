import React, { useEffect, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2, Upload, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser, BatchRecord, StudentRecord, SubjectRecord, TeacherRecord } from '../types';

export const StudentsView: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Add/Edit Student modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: '',
    roll_number: '',
    batch_id: 1,
    email: '',
    phone: '',
    photo_url: '',
    parent_name: '',
    parent_email: '',
    parent_phone: '',
    parent_relation: 'Father',
  });

  // CSV Import modal
  const [showCsv, setShowCsv] = useState(false);
  const [csvText, setCsvText] = useState(
    'roll_number,name,batch_code,email,phone,parent_name,parent_email,parent_phone\nN27-099,Kiran Deshmukh,NEET-M1,kiran.d@student.apexacademy.edu,+91-98800-99101,Mohan Deshmukh,mohan.d@parent.apexacademy.edu,+91-98451-99101'
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (batchFilter) qs.set('batchId', batchFilter);
      const [sRes, bRes] = await Promise.all([
        api.get<{ students: StudentRecord[] }>(`/api/students?${qs.toString()}`),
        api.get<{ batches: BatchRecord[] }>('/api/batches'),
      ]);
      setStudents(sRes.students);
      setBatches(bRes.batches);
      if (bRes.batches.length && !form.batch_id) {
        setForm((prev) => ({ ...prev, batch_id: bRes.batches[0].id }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [batchFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadData();
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({
      name: '',
      roll_number: '',
      batch_id: batches[0]?.id || 1,
      email: '',
      phone: '',
      photo_url: '',
      parent_name: '',
      parent_email: '',
      parent_phone: '',
      parent_relation: 'Father',
    });
    setShowModal(true);
  };

  const openEdit = (st: StudentRecord) => {
    setEditingId(st.id);
    setForm({
      name: st.name,
      roll_number: st.roll_number,
      batch_id: st.batch_id,
      email: st.email,
      phone: st.phone,
      photo_url: st.photo_url,
      parent_name: st.parent_name,
      parent_email: st.parent_email,
      parent_phone: st.parent_phone,
      parent_relation: st.parent_relation || 'Guardian',
    });
    setShowModal(true);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      setErr('Photo must be under 500KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, photo_url: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      if (editingId) {
        await api.put(`/api/students/${editingId}`, form);
        setMsg('Student record updated');
      } else {
        await api.post('/api/students', form);
        setMsg('New student enrolled');
      }
      setShowModal(false);
      await loadData();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const handleDeleteStudent = async (id: number, name: string) => {
    setErr('');
    try {
      await api.delete(`/api/students/${id}`);
      setMsg(`Removed ${name}`);
      await loadData();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const handleCsvImport = async () => {
    setErr('');
    setMsg('');
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setErr('Include a header row and at least one student row');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows = lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] || '';
      });
      return obj;
    });

    try {
      const res = await api.post<{ imported: number; skipped: Array<{ roll_number: string; reason: string }> }>(
        '/api/students/import-csv',
        { rows }
      );
      setShowCsv(false);
      setMsg(
        `Imported ${res.imported} student(s).${res.skipped.length ? ` Skipped ${res.skipped.length}: ${res.skipped.map((s) => `${s.roll_number} (${s.reason})`).join(', ')}` : ''}`
      );
      await loadData();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const downloadSampleCsv = () => {
    const sample =
      'roll_number,name,batch_code,email,phone,parent_name,parent_email,parent_phone\nN27-099,Kiran Deshmukh,NEET-M1,kiran.d@student.apexacademy.edu,+91-98800-99101,Mohan Deshmukh,mohan.d@parent.apexacademy.edu,+91-98451-99101\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'students_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Student Directory</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage enrolled students, parent contacts, and batch allocations
          </p>
        </div>

        {user.role === 'admin' && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowCsv(true)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>CSV Import</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Student</span>
            </button>
          </div>
        )}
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

      {/* Search & Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3"
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, roll number, or parent..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
          />
        </div>
        <select
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
        >
          <option value="">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          Search
        </button>
      </form>

      {/* Students Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4 font-medium">Roll No</th>
                <th className="py-3 px-4 font-medium">Student</th>
                <th className="py-3 px-4 font-medium">Batch</th>
                <th className="py-3 px-4 font-medium">Parent Contact</th>
                <th className="py-3 px-4 font-medium text-right">Attendance %</th>
                {user.role === 'admin' && <th className="py-3 px-4 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading students...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{st.roll_number}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        {st.photo_url ? (
                          <img
                            src={st.photo_url}
                            alt={st.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold">
                            {st.name[0]}
                          </div>
                        )}
                        <div>
                          <div className="font-medium">{st.name}</div>
                          <div className="text-xs text-slate-500">{st.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div>{st.batch_name}</div>
                      <div className="font-mono text-slate-400">{st.batch_code}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium">{st.parent_name}</div>
                      <div className="text-slate-500">{st.parent_phone} · {st.parent_email}</div>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                        st.stats.percentage < 75
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {st.stats.percentage}%
                    </td>
                    {user.role === 'admin' && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(st)}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Edit student"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStudent(st.id, st.name)}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 cursor-pointer"
                            title="Delete student"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Student Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">{editingId ? 'Edit Student' : 'Enroll New Student'}</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={form.roll_number}
                    onChange={(e) => setForm({ ...form, roll_number: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Batch</label>
                  <select
                    value={form.batch_id}
                    onChange={(e) => setForm({ ...form, batch_id: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Student Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              {!editingId && (
                <div>
                  <label className="block text-xs font-medium mb-1">Student Email</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">Student Photo (Optional)</label>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="text-xs" />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-500">Parent / Guardian Details</div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Parent name"
                    value={form.parent_name}
                    onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    placeholder="Parent phone"
                    value={form.parent_phone}
                    onChange={(e) => setForm({ ...form, parent_phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                  />
                </div>
                <input
                  type="email"
                  required
                  placeholder="Parent email"
                  value={form.parent_email}
                  onChange={(e) => setForm({ ...form, parent_email: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                {editingId ? 'Save Changes' : 'Enroll Student'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Bulk Import Students via CSV</h3>
              <button
                type="button"
                onClick={() => setShowCsv(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Valid batch codes: {batches.map((b) => b.code).join(', ')}</span>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download Template
              </button>
            </div>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => void handleCsvImport()}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
            >
              Import Students
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== BATCHES & SUBJECTS VIEW ====================
export const BatchesView: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [newBatch, setNewBatch] = useState({
    name: '',
    code: '',
    program: 'NEET UG',
    timing: '08:00 - 11:00',
    days_of_week: 'Mon, Wed, Fri',
    room: 'Room 202',
  });

  const [assignForm, setAssignForm] = useState({
    batch_id: 0,
    subject_id: 0,
    teacher_id: 0,
    weekly_hours: 4,
  });

  const loadAll = async () => {
    const [bRes, sRes, tRes] = await Promise.all([
      api.get<{ batches: BatchRecord[] }>('/api/batches'),
      api.get<{ subjects: SubjectRecord[] }>('/api/batches/subjects'),
      api.get<{ teachers: TeacherRecord[] }>('/api/batches/teachers'),
    ]);
    setBatches(bRes.batches);
    setSubjects(sRes.subjects);
    setTeachers(tRes.teachers);
    setAssignForm((prev) => ({
      ...prev,
      batch_id: prev.batch_id || bRes.batches[0]?.id || 0,
      subject_id: prev.subject_id || sRes.subjects[0]?.id || 0,
      teacher_id: prev.teacher_id || tRes.teachers[0]?.id || 0,
    }));
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post('/api/batches', newBatch);
      setMsg(`Batch ${newBatch.name} created`);
      setNewBatch({ name: '', code: '', program: 'NEET UG', timing: '08:00 - 11:00', days_of_week: 'Mon, Wed, Fri', room: 'Room 202' });
      await loadAll();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post(`/api/batches/${assignForm.batch_id}/assign`, {
        subject_id: assignForm.subject_id,
        teacher_id: assignForm.teacher_id,
        weekly_hours: assignForm.weekly_hours,
      });
      setMsg('Subject and faculty assigned');
      await loadAll();
    } catch (error) {
      setErr((error as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Batches &amp; Subject Assignments</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure coaching batches, class timings, subjects, and assigned faculty
        </p>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {batches.map((b) => (
          <div
            key={b.id}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                  {b.code} · {b.program}
                </div>
                <h2 className="text-lg font-semibold mt-0.5">{b.name}</h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {b.student_count} students
              </span>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <div>Timing: {b.timing} · {b.room}</div>
              <div>Days: {b.days_of_week}</div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">Assigned Subjects</div>
              {b.subjects.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between text-xs py-1">
                  <span className="font-medium">
                    {sub.subject_name} <span className="font-mono text-slate-400">({sub.subject_code})</span>
                  </span>
                  <span className="text-slate-500">
                    {sub.teacher_name} · {sub.weekly_hours}h/wk
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {user.role === 'admin' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateBatch}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-500" /> Create New Batch
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Batch Name (e.g. JEE Dropper)"
                value={newBatch.name}
                onChange={(e) => setNewBatch({ ...newBatch, name: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                placeholder="Code (e.g. JEE-D1)"
                value={newBatch.code}
                onChange={(e) => setNewBatch({ ...newBatch, code: e.target.value })}
                className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Program"
                value={newBatch.program}
                onChange={(e) => setNewBatch({ ...newBatch, program: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                placeholder="Timing"
                value={newBatch.timing}
                onChange={(e) => setNewBatch({ ...newBatch, timing: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                placeholder="Room"
                value={newBatch.room}
                onChange={(e) => setNewBatch({ ...newBatch, room: e.target.value })}
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <input
              type="text"
              required
              placeholder="Days of week"
              value={newBatch.days_of_week}
              onChange={(e) => setNewBatch({ ...newBatch, days_of_week: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              Create Batch
            </button>
          </form>

          <form
            onSubmit={handleAssign}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h3 className="text-base font-semibold">Assign Subject &amp; Teacher to Batch</h3>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={assignForm.batch_id}
                onChange={(e) => setAssignForm({ ...assignForm, batch_id: Number(e.target.value) })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={assignForm.subject_id}
                onChange={(e) => setAssignForm({ ...assignForm, subject_id: Number(e.target.value) })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={assignForm.teacher_id}
                onChange={(e) => setAssignForm({ ...assignForm, teacher_id: Number(e.target.value) })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={20}
                value={assignForm.weekly_hours}
                onChange={(e) => setAssignForm({ ...assignForm, weekly_hours: Number(e.target.value) })}
                className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              Assign Subject
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
