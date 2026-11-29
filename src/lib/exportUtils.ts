import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ReportRow } from '../types';

export function exportReportToExcel(rows: ReportRow[], title = 'Attendance Report'): void {
  const formatted = rows.map((r) => ({
    'Roll Number': r.roll_number,
    'Student Name': r.student_name,
    Batch: r.batch_name,
    'Total Sessions': r.total_sessions,
    Present: r.present,
    Late: r.late,
    Excused: r.excused,
    Absent: r.absent,
    'Attendance %': `${r.percentage}%`,
  }));

  const worksheet = XLSX.utils.json_to_sheet(formatted);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance');
  XLSX.writeFile(workbook, `${title.toLowerCase().replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportToPdf(
  rows: ReportRow[],
  subtitle: string,
  centreName = 'Apex Scholars Coaching Centre'
): void {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(15);
  doc.text(centreName, 14, 16);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Attendance Report — ${subtitle} (Generated ${new Date().toLocaleDateString()})`, 14, 23);

  autoTable(doc, {
    startY: 29,
    head: [['Roll No', 'Student Name', 'Batch', 'Sessions', 'Present', 'Late', 'Excused', 'Absent', 'Attendance %']],
    body: rows.map((r) => [
      r.roll_number,
      r.student_name,
      r.batch_name,
      r.total_sessions,
      r.present,
      r.late,
      r.excused,
      r.absent,
      `${r.percentage}%`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [79, 70, 229] },
  });

  doc.save(`attendance_report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
