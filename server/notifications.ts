import nodemailer from 'nodemailer';
import { db, getAllSettings, getStudentAttendanceStats } from './db.ts';

interface DispatchArgs {
  parentId: number | null;
  studentId: number | null;
  channel: 'email' | 'sms' | 'whatsapp';
  eventType: 'absence' | 'low_attendance' | 'weekly_summary' | 'leave_update';
  recipient: string;
  subject: string;
  message: string;
}

/**
 * Dispatches an alert to a parent via configured SMTP or built-in mock logger,
 * and records the notification in the SQLite `notifications` table.
 */
export async function dispatchNotification(args: DispatchArgs): Promise<void> {
  const settings = getAllSettings();
  const useSmtp =
    args.channel === 'email' &&
    settings.smtp_mode === 'smtp' &&
    Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

  let deliveryMode: 'mock' | 'smtp' = 'mock';
  let status: 'sent' | 'failed' = 'sent';

  if (useSmtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: args.recipient,
        subject: args.subject,
        text: args.message,
      });
      deliveryMode = 'smtp';
    } catch {
      status = 'failed';
    }
  }

  db.prepare(
    `INSERT INTO notifications (parent_id, student_id, channel, event_type, recipient, subject, message, delivery_mode, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    args.parentId,
    args.studentId,
    args.channel,
    args.eventType,
    args.recipient,
    args.subject,
    args.message,
    deliveryMode,
    status
  );
}

/**
 * Evaluates absence and low-attendance (< threshold%) alert triggers for a student
 * after an attendance status update.
 */
export async function evaluateAttendanceAlerts(
  studentId: number,
  sessionId: number,
  newStatus: string
): Promise<void> {
  const settings = getAllSettings();
  const threshold = Number(settings.attendance_threshold || 75);
  const emailEnabled = settings.email_alerts_enabled === 'true';
  const smsEnabled = settings.sms_alerts_enabled === 'true';
  const whatsappEnabled = settings.whatsapp_alerts_enabled === 'true';

  if (!emailEnabled && !smsEnabled && !whatsappEnabled) return;

  const student = db
    .prepare(
      `SELECT s.id, s.name, s.roll_number, p.id as parent_id, p.name as parent_name, p.email as parent_email, p.phone as parent_phone
       FROM students s
       JOIN parents p ON s.parent_id = p.id
       WHERE s.id = ?`
    )
    .get(studentId) as
    | {
        id: number;
        name: string;
        roll_number: string;
        parent_id: number;
        parent_name: string;
        parent_email: string;
        parent_phone: string;
      }
    | undefined;

  if (!student) return;

  const session = db
    .prepare(
      `SELECT ses.session_date, ses.start_time, sub.name as subject_name, b.name as batch_name
       FROM sessions ses
       JOIN subjects sub ON ses.subject_id = sub.id
       JOIN batches b ON ses.batch_id = b.id
       WHERE ses.id = ?`
    )
    .get(sessionId) as
    | { session_date: string; start_time: string; subject_name: string; batch_name: string }
    | undefined;

  if (!session) return;

  if (newStatus === 'Absent') {
    const msg = `Dear ${student.parent_name}, your ward ${student.name} (${student.roll_number}) was marked Absent for ${session.subject_name} (${session.batch_name}) on ${session.session_date} at ${session.start_time}.`;
    if (emailEnabled) {
      await dispatchNotification({
        parentId: student.parent_id,
        studentId: student.id,
        channel: 'email',
        eventType: 'absence',
        recipient: student.parent_email,
        subject: `Absence Alert: ${student.name} (${session.subject_name})`,
        message: msg,
      });
    }
    if (smsEnabled) {
      await dispatchNotification({
        parentId: student.parent_id,
        studentId: student.id,
        channel: 'sms',
        eventType: 'absence',
        recipient: student.parent_phone,
        subject: `Absence SMS`,
        message: msg,
      });
    }
    if (whatsappEnabled) {
      await dispatchNotification({
        parentId: student.parent_id,
        studentId: student.id,
        channel: 'whatsapp',
        eventType: 'absence',
        recipient: student.parent_phone,
        subject: `Absence WhatsApp`,
        message: msg,
      });
    }
  }

  const stats = getStudentAttendanceStats(studentId);
  if (stats.total >= 5 && stats.percentage < threshold) {
    const recentLowAlert = db
      .prepare(
        `SELECT id FROM notifications
         WHERE student_id = ? AND event_type = 'low_attendance'
           AND created_at >= datetime('now', '-24 hours')`
      )
      .get(studentId);

    if (!recentLowAlert) {
      const msg = `Attendance Warning: ${student.name} (${student.roll_number}) has dropped to ${stats.percentage}% overall attendance (${stats.present + stats.late + stats.excused}/${stats.total} classes), below the required ${threshold}% threshold.`;
      if (emailEnabled) {
        await dispatchNotification({
          parentId: student.parent_id,
          studentId: student.id,
          channel: 'email',
          eventType: 'low_attendance',
          recipient: student.parent_email,
          subject: `Low Attendance Alert (${stats.percentage}%): ${student.name}`,
          message: msg,
        });
      }
      if (smsEnabled) {
        await dispatchNotification({
          parentId: student.parent_id,
          studentId: student.id,
          channel: 'sms',
          eventType: 'low_attendance',
          recipient: student.parent_phone,
          subject: `Low Attendance SMS`,
          message: msg,
        });
      }
    }
  }
}
