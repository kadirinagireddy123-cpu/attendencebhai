import React, { useEffect, useState } from 'react';
import { MapPin, RotateCcw, Save } from 'lucide-react';
import { api } from '../lib/api';

interface SettingsViewProps {
  onSettingsUpdated: (centreName: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onSettingsUpdated }) => {
  const [form, setForm] = useState<Record<string, string>>({
    centre_name: 'Apex Scholars Coaching Centre',
    attendance_threshold: '75',
    grace_period_minutes: '10',
    qr_validity_minutes: '5',
    centre_latitude: '12.9716',
    centre_longitude: '77.5946',
    centre_radius_meters: '250',
    geofence_enabled: 'true',
    email_alerts_enabled: 'true',
    sms_alerts_enabled: 'true',
    whatsapp_alerts_enabled: 'false',
    smtp_mode: 'mock',
  });
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get<{ settings: Record<string, string> }>('/api/settings')
      .then((res) => setForm((prev) => ({ ...prev, ...res.settings })))
      .catch(() => undefined);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    try {
      const res = await api.put<{ settings: Record<string, string>; message: string }>('/api/settings', form);
      setForm(res.settings);
      onSettingsUpdated(res.settings.centre_name);
      setMsg(res.message);
    } finally {
      setSaving(false);
    }
  };

  const useCurrentGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setForm((prev) => ({
        ...prev,
        centre_latitude: pos.coords.latitude.toFixed(6),
        centre_longitude: pos.coords.longitude.toFixed(6),
      }));
    });
  };

  const handleResetDemo = async () => {
    const res = await api.post<{ message: string }>('/api/admin/reset-demo');
    setMsg(res.message);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Centre Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure attendance thresholds, late grace period, QR validity, geofence, and alerts
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleResetDemo()}
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Demo Data</span>
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6"
      >
        <div className="space-y-4">
          <h2 className="text-sm font-semibold">Institute &amp; Attendance Rules</h2>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Coaching Centre Name</label>
            <input
              type="text"
              value={form.centre_name}
              onChange={(e) => setForm({ ...form, centre_name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Minimum Threshold (%)</label>
              <input
                type="number"
                min={50}
                max={95}
                value={form.attendance_threshold}
                onChange={(e) => setForm({ ...form, attendance_threshold: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Late Grace Period (mins)</label>
              <input
                type="number"
                min={0}
                max={45}
                value={form.grace_period_minutes}
                onChange={(e) => setForm({ ...form, grace_period_minutes: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">QR Code Validity (mins)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={form.qr_validity_minutes}
                onChange={(e) => setForm({ ...form, qr_validity_minutes: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Anti-Proxy Geofence</h2>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.geofence_enabled === 'true'}
                onChange={(e) => setForm({ ...form, geofence_enabled: e.target.checked ? 'true' : 'false' })}
              />
              <span>Enforce Geofence Check</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Centre Latitude</label>
              <input
                type="text"
                value={form.centre_latitude}
                onChange={(e) => setForm({ ...form, centre_latitude: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Centre Longitude</label>
              <input
                type="text"
                value={form.centre_longitude}
                onChange={(e) => setForm({ ...form, centre_longitude: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Allowed Radius (meters)</label>
              <input
                type="number"
                min={50}
                max={5000}
                value={form.centre_radius_meters}
                onChange={(e) => setForm({ ...form, centre_radius_meters: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={useCurrentGps}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" /> Set to my current GPS coordinates
          </button>
        </div>

        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-sm font-semibold">Parent Notification Channels</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.email_alerts_enabled === 'true'}
                onChange={(e) => setForm({ ...form, email_alerts_enabled: e.target.checked ? 'true' : 'false' })}
              />
              <span>Email Alerts (SMTP / Mock)</span>
            </label>
            <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.sms_alerts_enabled === 'true'}
                onChange={(e) => setForm({ ...form, sms_alerts_enabled: e.target.checked ? 'true' : 'false' })}
              />
              <span>SMS Alerts (Mock Gateway)</span>
            </label>
            <label className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.whatsapp_alerts_enabled === 'true'}
                onChange={(e) => setForm({ ...form, whatsapp_alerts_enabled: e.target.checked ? 'true' : 'false' })}
              />
              <span>WhatsApp Alerts (Mock)</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </form>
    </div>
  );
};
