# Smart Attendance Monitoring System for Coaching Centres

A full-stack web application for coaching centres to mark, track, and analyse student attendance across multiple batches and subjects, with anti-proxy QR & geofence checks, webcam face check-in, leave management, automated parent alerts, audit logs, and PDF/Excel/CSV reports.

## Folder Structure

```
├── server.ts                  # Express + Vite server entry point (Port 3000)
├── server/
│   ├── db.ts                  # SQLite schema (13 tables) & Haversine/stats helpers
│   ├── auth.ts                # Scrypt password hashing, HMAC Bearer tokens, RBAC
│   ├── notifications.ts       # Mock & optional SMTP parent alert dispatcher
│   ├── seed.ts                # Idempotent demo seeder (40 students, 4 batches, 30 days)
│   └── routes/
│       ├── auth.ts            # Login, profile, password change & reset
│       ├── students.ts        # Student CRUD & CSV bulk import
│       ├── batches.ts         # Batches, subjects & teacher assignments
│       ├── sessions.ts        # Class scheduling & time-limited QR generation
│       ├── attendance.ts      # Manual, QR+geofence, face check-in & student summary
│       ├── leaves.ts          # Leave requests & approval (auto-marks Excused)
│       ├── reports.ts         # Filtered analytics & CSV export
│       └── admin.ts           # Role dashboards, notifications, audit logs, settings
└── src/
    ├── App.tsx                # Role-based router & light/dark theme manager
    ├── types.ts               # Shared TypeScript models
    ├── lib/
    │   ├── api.ts             # In-memory Bearer token API client
    │   └── exportUtils.ts     # Excel (.xlsx) & PDF (jsPDF) export helpers
    └── components/
        ├── LoginView.tsx      # Split-screen login, password reset & 1-click demo roles
        ├── Layout.tsx         # Responsive sidebar, 3-zone header & theme toggle
        ├── Dashboards.tsx     # Admin, Teacher, Student & Parent dashboards + Chart.js
        ├── AttendanceWorkspace.tsx # Manual register, QR & geofence simulator, Face kiosk
        ├── StudentsAndBatches.tsx  # Student directory, CSV import & batch manager
        ├── LeavesAndAlerts.tsx     # Leave approvals & Parent Alert Center
        ├── ReportsAndAudit.tsx     # Reports & immutable audit trail
        ├── SettingsView.tsx        # Thresholds, grace period, QR TTL & geofence config
        └── ProjectDocsView.tsx     # In-app ER schema, DFD, report outline & test cases
```

## Setup & Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The SQLite database (`data/attendance.db`) initializes and seeds automatically on first run.

## Default Demo Logins

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Admin** | Dr. Rajeshwar Rao | `admin@apexacademy.edu` | `Admin@123` |
| **Teacher** | Prof. Ananya Sharma | `ananya.sharma@apexacademy.edu` | `Teacher@123` |
| **Student** | Aarav Patel (`N27-001`) | `aarav.patel@student.apexacademy.edu` | `Student@123` |
| **Parent** | Suresh Patel | `suresh.patel@parent.apexacademy.edu` | `Parent@123` |

## Database Tables (13 Tables)

`users`, `teachers`, `parents`, `batches`, `subjects`, `batch_subjects`, `students`, `sessions`, `attendance`, `leave_requests`, `notifications`, `audit_logs`, `settings`.
