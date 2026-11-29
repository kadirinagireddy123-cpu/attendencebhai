import { db, initSchema } from './db.ts';
import { hashPassword } from './auth.ts';

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

/**
 * Seeds realistic demo data for the coaching centre if the database is empty:
 * - 1 Admin, 3 Teachers, 4 Batches, 5 Subjects, 40 Students + Parents
 * - 30 days of historical sessions & attendance + Today's active sessions
 * - Sample leave requests, parent notifications, and audit logs
 */
export function seedDatabaseIfEmpty(forceReset = false): void {
  initSchema();

  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0 && !forceReset) {
    return;
  }

  const runSeed = db.transaction(() => {
    if (forceReset) {
      db.exec(`
        DELETE FROM audit_logs;
        DELETE FROM notifications;
        DELETE FROM leave_requests;
        DELETE FROM attendance;
        DELETE FROM sessions;
        DELETE FROM students;
        DELETE FROM batch_subjects;
        DELETE FROM subjects;
        DELETE FROM batches;
        DELETE FROM parents;
        DELETE FROM teachers;
        DELETE FROM users;
      `);
    }

    const adminHash = hashPassword('Admin@123');
    const teacherHash = hashPassword('Teacher@123');
    const studentHash = hashPassword('Student@123');
    const parentHash = hashPassword('Parent@123');

    const insertUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role, avatar_url) VALUES (?, ?, ?, ?, ?)`
    );

    // 1. Admin
    const adminUserId = Number(
      insertUser.run(
        'Dr. Rajeshwar Rao',
        'admin@apexacademy.edu',
        adminHash,
        'admin',
        '/src/assets/images/avatar_admin_1795957366796.jpg'
      ).lastInsertRowid
    );

    // 2. 3 Teachers
    const teacherConfigs = [
      {
        name: 'Prof. Ananya Sharma',
        email: 'ananya.sharma@apexacademy.edu',
        code: 'FAC-101',
        spec: 'Physics (Mechanics & Optics)',
        phone: '+91-98450-11001',
        avatar: '/src/assets/images/avatar_teacher_1795957366874.jpg',
      },
      {
        name: 'Prof. Vikram Mehta',
        email: 'vikram.mehta@apexacademy.edu',
        code: 'FAC-102',
        spec: 'Chemistry (Organic & Physical)',
        phone: '+91-98450-11002',
        avatar: '',
      },
      {
        name: 'Prof. Priya Nair',
        email: 'priya.nair@apexacademy.edu',
        code: 'FAC-103',
        spec: 'Mathematics & Biology',
        phone: '+91-98450-11003',
        avatar: '',
      },
    ];

    const insertTeacher = db.prepare(
      `INSERT INTO teachers (user_id, employee_code, specialization, phone) VALUES (?, ?, ?, ?)`
    );
    const teacherIds: number[] = [];
    for (const tc of teacherConfigs) {
      const uid = Number(insertUser.run(tc.name, tc.email, teacherHash, 'teacher', tc.avatar).lastInsertRowid);
      const tid = Number(insertTeacher.run(uid, tc.code, tc.spec, tc.phone).lastInsertRowid);
      teacherIds.push(tid);
    }

    // 3. 4 Batches
    const insertBatch = db.prepare(
      `INSERT INTO batches (name, code, program, timing, days_of_week, room) VALUES (?, ?, ?, ?, ?, ?)`
    );
    const batchDefs = [
      ['NEET 2027 Morning', 'NEET-M1', 'NEET UG', '07:30 - 10:30', 'Mon, Tue, Wed, Thu, Fri, Sat', 'Hall A-201'],
      ['JEE Main & Adv Evening', 'JEE-E1', 'JEE Advanced', '16:00 - 19:00', 'Mon, Tue, Wed, Thu, Fri, Sat', 'Hall B-104'],
      ['Foundation Class 10', 'FND-10', 'Foundation', '15:30 - 17:30', 'Mon, Wed, Fri', 'Room C-102'],
      ['NEET Crash Weekend', 'NEET-WK', 'NEET Intensive', '09:00 - 13:00', 'Sat, Sun', 'Auditorium 1'],
    ];
    const batchIds = batchDefs.map((b) => Number(insertBatch.run(...b).lastInsertRowid));

    // 4. Subjects
    const insertSubject = db.prepare(`INSERT INTO subjects (name, code, color_hex) VALUES (?, ?, ?)`);
    const subjectDefs = [
      ['Physics', 'PHY', '#4f46e5'],
      ['Organic Chemistry', 'CHM-O', '#0d9488'],
      ['Physical Chemistry', 'CHM-P', '#0284c7'],
      ['Mathematics', 'MAT', '#d97706'],
      ['Biology', 'BIO', '#16a34a'],
    ];
    const subjectIds = subjectDefs.map((s) => Number(insertSubject.run(...s).lastInsertRowid));

    // 5. Batch-Subject-Teacher mapping
    const insertBS = db.prepare(
      `INSERT INTO batch_subjects (batch_id, subject_id, teacher_id, weekly_hours) VALUES (?, ?, ?, ?)`
    );
    // NEET Morning: Physics (T0), Organic Chem (T1), Biology (T2)
    insertBS.run(batchIds[0], subjectIds[0], teacherIds[0], 6);
    insertBS.run(batchIds[0], subjectIds[1], teacherIds[1], 5);
    insertBS.run(batchIds[0], subjectIds[4], teacherIds[2], 7);
    // JEE Evening: Physics (T0), Physical Chem (T1), Math (T2)
    insertBS.run(batchIds[1], subjectIds[0], teacherIds[0], 6);
    insertBS.run(batchIds[1], subjectIds[2], teacherIds[1], 5);
    insertBS.run(batchIds[1], subjectIds[3], teacherIds[2], 7);
    // Foundation 10: Physics (T0), Math (T2)
    insertBS.run(batchIds[2], subjectIds[0], teacherIds[0], 3);
    insertBS.run(batchIds[2], subjectIds[3], teacherIds[2], 4);
    // NEET Crash Weekend: Organic Chem (T1), Biology (T2)
    insertBS.run(batchIds[3], subjectIds[1], teacherIds[1], 4);
    insertBS.run(batchIds[3], subjectIds[4], teacherIds[2], 4);

    // 6. 40 Students (10 per batch) + Parents
    const studentFirstNames = [
      'Aarav', 'Diya', 'Rohan', 'Sneha', 'Vivaan', 'Anika', 'Kabir', 'Meera', 'Aditya', 'Isha',
      'Arjun', 'Kavya', 'Siddharth', 'Riya', 'Pranav', 'Nandini', 'Karan', 'Tanvi', 'Dev', 'Pooja',
      'Harsh', 'Shreya', 'Yash', 'Aarti', 'Nikhil', 'Sanya', 'Manav', 'Kritika', 'Varun', 'Aditi',
      'Lakshay', 'Bhavna', 'Ritik', 'Pallavi', 'Tejas', 'Swati', 'Omkar', 'Zoya', 'Gaurav', 'Neha',
    ];
    const lastNames = [
      'Patel', 'Reddy', 'Verma', 'Iyer', 'Kulkarni', 'Gupta', 'Menon', 'Joshi', 'Agarwal', 'Bhat',
    ];
    const rollPrefixes = ['N27', 'J27', 'F10', 'NWK'];

    const insertParent = db.prepare(
      `INSERT INTO parents (user_id, name, phone, email, relation) VALUES (?, ?, ?, ?, ?)`
    );
    const insertStudent = db.prepare(
      `INSERT INTO students (user_id, roll_number, name, batch_id, parent_id, email, phone, photo_url, face_signature, enrollment_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const studentsList: Array<{ id: number; userId: number; batchId: number; parentId: number; name: string; roll: string; parentName: string; parentEmail: string; parentPhone: string }> = [];

    for (let i = 0; i < 40; i++) {
      const batchIdx = Math.floor(i / 10);
      const posInBatch = (i % 10) + 1;
      const first = studentFirstNames[i];
      const last = lastNames[i % lastNames.length];
      const fullName = `${first} ${last}`;
      const roll = `${rollPrefixes[batchIdx]}-${String(posInBatch).padStart(3, '0')}`;
      const studentEmail =
        i === 0
          ? 'aarav.patel@student.apexacademy.edu'
          : `${first.toLowerCase()}.${last.toLowerCase()}${i}@student.apexacademy.edu`;
      const studentPhone = `+91-98800-${String(10000 + i)}`;

      // Parent account (Aarav Patel & Diya Patel share demo parent Suresh Patel on index 0)
      let parentId: number;
      let parentName: string;
      let parentEmail: string;
      let parentPhone: string;

      if (i === 0) {
        parentName = 'Suresh Patel';
        parentEmail = 'suresh.patel@parent.apexacademy.edu';
        parentPhone = '+91-98451-55001';
        const pUid = Number(
          insertUser.run(parentName, parentEmail, parentHash, 'parent', '').lastInsertRowid
        );
        parentId = Number(
          insertParent.run(pUid, parentName, parentPhone, parentEmail, 'Father').lastInsertRowid
        );
      } else {
        parentName = `${i % 2 === 0 ? 'Rajesh' : 'Sunita'} ${last}`;
        parentEmail = `parent.${first.toLowerCase()}${i}@parent.apexacademy.edu`;
        parentPhone = `+91-98451-${String(55001 + i)}`;
        const pUid = Number(
          insertUser.run(parentName, parentEmail, parentHash, 'parent', '').lastInsertRowid
        );
        parentId = Number(
          insertParent
            .run(pUid, parentName, parentPhone, parentEmail, i % 2 === 0 ? 'Father' : 'Mother')
            .lastInsertRowid
        );
      }

      const sAvatar = i === 0 ? '/src/assets/images/avatar_student_1795957367662.jpg' : '';
      const sUid = Number(
        insertUser.run(fullName, studentEmail, studentHash, 'student', sAvatar).lastInsertRowid
      );
      const sid = Number(
        insertStudent.run(
          sUid,
          roll,
          fullName,
          batchIds[batchIdx],
          parentId,
          studentEmail,
          studentPhone,
          sAvatar,
          `face-sig-${roll.toLowerCase()}`,
          formatDateOffset(-45)
        ).lastInsertRowid
      );

      studentsList.push({
        id: sid,
        userId: sUid,
        batchId: batchIds[batchIdx],
        parentId,
        name: fullName,
        roll,
        parentName,
        parentEmail,
        parentPhone,
      });
    }

    // 7. 30 Days of Sessions & Attendance + Today's Live Sessions
    const insertSession = db.prepare(
      `INSERT INTO sessions (batch_id, subject_id, teacher_id, session_date, start_time, end_time, topic, qr_token, qr_expires_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertAtt = db.prepare(
      `INSERT INTO attendance (session_id, student_id, status, check_in_time, method, ip_address, device_info, latitude, longitude, distance_meters, marked_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const batchSubjects = db
      .prepare('SELECT batch_id, subject_id, teacher_id FROM batch_subjects')
      .all() as Array<{ batch_id: number; subject_id: number; teacher_id: number }>;

    const topicsBySubject: Record<number, string[]> = {
      [subjectIds[0]]: ['Rotational Dynamics', 'Electrostatics & Gauss Law', 'Ray Optics', 'Thermodynamics', 'SHM & Waves'],
      [subjectIds[1]]: ['Stereochemistry', 'Aldehydes & Ketones', 'Aromatic Hydrocarbons', 'Reaction Mechanisms', 'Biomolecules'],
      [subjectIds[2]]: ['Chemical Equilibrium', 'Electrochemistry', 'Chemical Kinetics', 'Atomic Structure', 'Solutions'],
      [subjectIds[3]]: ['Definite Integration', 'Vectors & 3D Geometry', 'Complex Numbers', 'Matrices & Determinants', 'Probability'],
      [subjectIds[4]]: ['Human Physiology', 'Molecular Genetics', 'Plant Anatomy', 'Biotechnology Principles', 'Ecology'],
    };

    const teacherUserMap = new Map<number, number>();
    const tRows = db.prepare('SELECT id, user_id FROM teachers').all() as Array<{ id: number; user_id: number }>;
    for (const tr of tRows) teacherUserMap.set(tr.id, tr.user_id);

    const todayStr = formatDateOffset(0);
    let sampleSessionIdForAudit = 0;

    // Historical 29 days (-29 .. -1)
    for (let day = -29; day <= -1; day++) {
      const dateStr = formatDateOffset(day);
      const dayOfWeek = new Date(dateStr + 'T00:00:00Z').getUTCDay(); // 0=Sun

      for (const bs of batchSubjects) {
        // Weekend batch runs on Sat/Sun; others Mon-Sat (skip Sun)
        const isWeekendBatch = bs.batch_id === batchIds[3];
        if (!isWeekendBatch && dayOfWeek === 0) continue;
        if (isWeekendBatch && dayOfWeek !== 0 && dayOfWeek !== 6) continue;
        // Thin out so ~1-2 sessions per batch per day
        if ((Math.abs(day) + bs.subject_id) % 2 !== 0 && !isWeekendBatch) continue;

        const topics = topicsBySubject[bs.subject_id] || ['Core Lecture'];
        const topic = topics[Math.abs(day) % topics.length];
        const startTime = bs.batch_id === batchIds[1] ? '16:00' : bs.batch_id === batchIds[2] ? '15:30' : '08:00';
        const endTime = bs.batch_id === batchIds[1] ? '17:30' : bs.batch_id === batchIds[2] ? '17:00' : '09:30';

        const sessionId = Number(
          insertSession.run(
            bs.batch_id,
            bs.subject_id,
            bs.teacher_id,
            dateStr,
            startTime,
            endTime,
            topic,
            null,
            null,
            'completed'
          ).lastInsertRowid
        );
        if (!sampleSessionIdForAudit) sampleSessionIdForAudit = sessionId;

        const batchStudents = studentsList.filter((st) => st.batchId === bs.batch_id);
        const teacherUid = teacherUserMap.get(bs.teacher_id) || adminUserId;

        for (let sIdx = 0; sIdx < batchStudents.length; sIdx++) {
          const st = batchStudents[sIdx];
          // Give students realistic attendance rates; make indices 3, 7, 14, 24, 33 drop below 75%
          const isLowStudent = [3, 7, 14, 24, 33].includes(studentsList.indexOf(st));
          const seedRoll = (Math.abs(day) * 13 + st.id * 7 + bs.subject_id * 3) % 100;

          let status: 'Present' | 'Absent' | 'Late' | 'Excused' = 'Present';
          if (isLowStudent) {
            if (seedRoll < 38) status = 'Absent';
            else if (seedRoll < 48) status = 'Late';
          } else {
            if (seedRoll < 7) status = 'Absent';
            else if (seedRoll < 15) status = 'Late';
            else if (seedRoll === 15) status = 'Excused';
          }

          const method = status === 'Absent' ? 'manual' : status === 'Excused' ? 'leave' : seedRoll % 3 === 0 ? 'qr' : 'manual';
          const checkIn =
            status === 'Absent' || status === 'Excused'
              ? null
              : `${dateStr} ${startTime}:${status === 'Late' ? '14' : '02'}`;

          insertAtt.run(
            sessionId,
            st.id,
            status,
            checkIn,
            method,
            method === 'qr' ? '192.168.1.' + (20 + (st.id % 50)) : null,
            method === 'qr' ? 'Mobile Safari / Android Chrome' : null,
            method === 'qr' ? 12.9718 : null,
            method === 'qr' ? 77.5949 : null,
            method === 'qr' ? 35 : null,
            teacherUid
          );
        }
      }
    }

    // Today's active & scheduled sessions so teachers & students can test live right away
    const todayExpiry = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    const todaySessions = [
      {
        batchId: batchIds[0],
        subjectId: subjectIds[0],
        teacherId: teacherIds[0],
        start: '07:30',
        end: '09:00',
        topic: 'Electrostatics — Problem Solving Session',
        status: 'active',
        qr: 'APEX-QR-NEET-PHY-TODAY',
        preMark: true,
      },
      {
        batchId: batchIds[0],
        subjectId: subjectIds[4],
        teacherId: teacherIds[2],
        start: '09:15',
        end: '10:30',
        topic: 'Human Physiology — Neural Control',
        status: 'active',
        qr: 'APEX-QR-NEET-BIO-TODAY',
        preMark: false,
      },
      {
        batchId: batchIds[1],
        subjectId: subjectIds[2],
        teacherId: teacherIds[1],
        start: '16:00',
        end: '17:30',
        topic: 'Electrochemistry & Nernst Equation',
        status: 'scheduled',
        qr: 'APEX-QR-JEE-CHM-TODAY',
        preMark: false,
      },
      {
        batchId: batchIds[2],
        subjectId: subjectIds[3],
        teacherId: teacherIds[2],
        start: '15:30',
        end: '17:00',
        topic: 'Quadratic Equations & Graphs',
        status: 'scheduled',
        qr: 'APEX-QR-FND-MAT-TODAY',
        preMark: false,
      },
    ];

    for (const ts of todaySessions) {
      const sesId = Number(
        insertSession.run(
          ts.batchId,
          ts.subjectId,
          ts.teacherId,
          todayStr,
          ts.start,
          ts.end,
          ts.topic,
          ts.qr,
          todayExpiry,
          ts.status
        ).lastInsertRowid
      );
      if (ts.preMark) {
        const batchStudents = studentsList.filter((st) => st.batchId === ts.batchId);
        const tUid = teacherUserMap.get(ts.teacherId) || adminUserId;
        // Mark first 8 students so student #0 (Aarav) has today's live row or can test other active session!
        for (let idx = 1; idx < batchStudents.length; idx++) {
          const st = batchStudents[idx];
          const stStatus = idx === 3 ? 'Absent' : idx === 5 ? 'Late' : 'Present';
          insertAtt.run(
            sesId,
            st.id,
            stStatus,
            stStatus === 'Absent' ? null : `${todayStr} ${ts.start}:03`,
            idx % 2 === 0 ? 'qr' : 'manual',
            idx % 2 === 0 ? '192.168.1.44' : null,
            idx % 2 === 0 ? 'Android Chrome' : null,
            12.9716,
            77.5946,
            18,
            tUid
          );
        }
      }
    }

    // 8. Leave Requests
    const insertLeave = db.prepare(
      `INSERT INTO leave_requests (student_id, requested_by_user_id, start_date, end_date, reason, status, reviewed_by_user_id, review_note, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertLeave.run(
      studentsList[0].id,
      studentsList[0].userId,
      formatDateOffset(2),
      formatDateOffset(3),
      'Family medical appointment out of town',
      'Pending',
      null,
      '',
      null
    );
    insertLeave.run(
      studentsList[4].id,
      studentsList[4].userId,
      formatDateOffset(-5),
      formatDateOffset(-4),
      'Viral fever recovery (doctor certificate submitted)',
      'Approved',
      adminUserId,
      'Approved with medical note',
      formatDateOffset(-5) + ' 10:15:00'
    );
    insertLeave.run(
      studentsList[11].id,
      studentsList[11].userId,
      formatDateOffset(1),
      formatDateOffset(1),
      'School science olympiad regional round',
      'Pending',
      null,
      '',
      null
    );
    insertLeave.run(
      studentsList[14].id,
      studentsList[14].userId,
      formatDateOffset(-10),
      formatDateOffset(-9),
      'Personal travel',
      'Rejected',
      adminUserId,
      'Prior test scheduled on that date',
      formatDateOffset(-10) + ' 14:00:00'
    );

    // 9. Notifications (seeded mock alert history)
    const insertNotif = db.prepare(
      `INSERT INTO notifications (parent_id, student_id, channel, event_type, recipient, subject, message, delivery_mode, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'mock', 'sent')`
    );
    for (const idx of [3, 7, 14, 24]) {
      const st = studentsList[idx];
      insertNotif.run(
        st.parentId,
        st.id,
        'email',
        'low_attendance',
        st.parentEmail,
        `Low Attendance Alert: ${st.name}`,
        `Attendance Warning: ${st.name} (${st.roll}) has fallen below the 75% minimum attendance threshold.`
      );
      insertNotif.run(
        st.parentId,
        st.id,
        'sms',
        'absence',
        st.parentPhone,
        'Absence SMS',
        `Dear ${st.parentName}, ${st.name} (${st.roll}) was marked Absent in today's Physics session.`
      );
    }

    // 10. Audit Logs
    const insertAudit = db.prepare(
      `INSERT INTO audit_logs (attendance_id, session_id, student_id, actor_user_id, actor_name, actor_role, old_status, new_status, reason, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    if (sampleSessionIdForAudit) {
      insertAudit.run(
        null,
        sampleSessionIdForAudit,
        studentsList[0].id,
        adminUserId,
        'Dr. Rajeshwar Rao',
        'admin',
        'Absent',
        'Excused',
        'Verified medical certificate submitted by parent',
        '127.0.0.1'
      );
      insertAudit.run(
        null,
        sampleSessionIdForAudit,
        studentsList[2].id,
        adminUserId,
        'Prof. Ananya Sharma',
        'teacher',
        'Late',
        'Present',
        'Student had arrived on time but QR scanner jammed',
        '192.168.1.12'
      );
    }
  });

  runSeed();
}
