import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { formatThaiDate, formatThaiDateTime, getBangkokDateISO } from "@/lib/datetime";
import {
  formatAttendanceStatus,
  formatLeaveStatus,
  formatLeaveType,
  sanitizeCsvCell,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type") || "attendance";
  const dateFrom = searchParams.get("from") || getBangkokDateISO();
  const dateTo = searchParams.get("to") || getBangkokDateISO();
  const dormitoryId = searchParams.get("dormitoryId") || "";

  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!["attendance", "leaves", "students"].includes(type)) {
    return NextResponse.json({ error: "Invalid report type" }, { status: 400 });
  }
  if (!ISO_DATE_RE.test(dateFrom) || !ISO_DATE_RE.test(dateTo)) {
    return NextResponse.json({ error: "Invalid date format (YYYY-MM-DD)" }, { status: 400 });
  }
  if (dormitoryId) {
    if (!UUID_RE.test(dormitoryId)) {
      return NextResponse.json({ error: "Invalid dormitoryId" }, { status: 400 });
    }
    if (!ctx.isAdmin && !ctx.assignedDormitoryIds.includes(dormitoryId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const supabase = await createClient();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Asrama Platform";
  workbook.created = new Date();

  let rowCount = 0;

  if (type === "attendance") {
    const sheet = workbook.addWorksheet("เช็คชื่อกลางคืน");
    sheet.columns = [
      { header: "วันที่", key: "date", width: 16 },
      { header: "หอพัก", key: "dorm", width: 24 },
      { header: "ห้อง", key: "room", width: 12 },
      { header: "รหัสนักเรียน", key: "code", width: 16 },
      { header: "ชื่อ-นามสกุล", key: "name", width: 28 },
      { header: "สถานะ", key: "status", width: 14 },
      { header: "เช็คช้า", key: "late", width: 10 },
      { header: "อัตโนมัติ", key: "auto", width: 10 },
      { header: "หมายเหตุ", key: "reason", width: 32 },
    ];

    let query = supabase
      .from("nightly_attendance_records")
      .select(
        "attendance_date, status, is_late, is_auto_marked, reason, dormitories(name), rooms(code), students(student_code, first_name, last_name)"
      )
      .gte("attendance_date", dateFrom)
      .lte("attendance_date", dateTo)
      .order("attendance_date", { ascending: false })
      .limit(5000);

    if (dormitoryId) {
      query = query.eq("dormitory_id", dormitoryId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    for (const row of data ?? []) {
      const dorm = Array.isArray(row.dormitories) ? row.dormitories[0] : row.dormitories;
      const room = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
      const student = Array.isArray(row.students) ? row.students[0] : row.students;
      sheet.addRow({
        date: formatThaiDate(row.attendance_date),
        dorm: sanitizeCsvCell(dorm?.name ?? "-"),
        room: sanitizeCsvCell(room?.code ?? "-"),
        code: sanitizeCsvCell(student?.student_code ?? "-"),
        name: sanitizeCsvCell(`${student?.first_name ?? ""} ${student?.last_name ?? ""}`.trim()),
        status: formatAttendanceStatus(row.status).label,
        late: row.is_late ? "ใช่" : "ไม่",
        auto: row.is_auto_marked ? "ใช่" : "ไม่",
        reason: sanitizeCsvCell(row.reason ?? ""),
      });
      rowCount++;
    }
    sheet.getRow(1).font = { bold: true };
  } else if (type === "leaves") {
    const sheet = workbook.addWorksheet("ประวัติการลา");
    sheet.columns = [
      { header: "รหัสนักเรียน", key: "code", width: 16 },
      { header: "ชื่อ-นามสกุล", key: "name", width: 28 },
      { header: "หอพัก", key: "dorm", width: 24 },
      { header: "ประเภท", key: "type", width: 16 },
      { header: "เริ่มลา", key: "start", width: 22 },
      { header: "คาดว่าจะกลับ", key: "expected", width: 22 },
      { header: "สถานะ", key: "status", width: 16 },
      { header: "เหตุผล", key: "reason", width: 34 },
    ];

    let query = supabase
      .from("leave_records")
      .select(
        "leave_type, start_at, expected_return_at, status, reason, dormitories(name), students(student_code, first_name, last_name)"
      )
      .gte("start_at", `${dateFrom}T00:00:00+07:00`)
      .lte("start_at", `${dateTo}T23:59:59+07:00`)
      .order("start_at", { ascending: false })
      .limit(5000);

    if (dormitoryId) {
      query = query.eq("dormitory_id", dormitoryId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    for (const row of data ?? []) {
      const dorm = Array.isArray(row.dormitories) ? row.dormitories[0] : row.dormitories;
      const student = Array.isArray(row.students) ? row.students[0] : row.students;
      sheet.addRow({
        code: sanitizeCsvCell(student?.student_code ?? "-"),
        name: sanitizeCsvCell(`${student?.first_name ?? ""} ${student?.last_name ?? ""}`.trim()),
        dorm: sanitizeCsvCell(dorm?.name ?? "-"),
        type: formatLeaveType(row.leave_type),
        start: formatThaiDateTime(row.start_at),
        expected: formatThaiDateTime(row.expected_return_at),
        status: formatLeaveStatus(row.status).label,
        reason: sanitizeCsvCell(row.reason ?? ""),
      });
      rowCount++;
    }
    sheet.getRow(1).font = { bold: true };
  } else {
    const sheet = workbook.addWorksheet("รายชื่อนักเรียน");
    sheet.columns = [
      { header: "รหัสนักเรียน", key: "code", width: 16 },
      { header: "ชื่อ-นามสกุล", key: "name", width: 28 },
      { header: "ชื่อเล่น", key: "nick", width: 12 },
      { header: "ชั้นศาสนา", key: "religious_grade", width: 14 },
      { header: "ชั้นสามัญ", key: "general_grade", width: 14 },
      { header: "ค่าเดิม (ระดับชั้น/ห้อง)", key: "legacy_grade", width: 20 },
      { header: "หอพัก", key: "dorm", width: 22 },
      { header: "ห้องพัก", key: "room", width: 14 },
      { header: "เบอร์ติดต่อ", key: "phone", width: 16 },
      { header: "ผู้ปกครอง", key: "parent", width: 22 },
      { header: "เบอร์ผู้ปกครอง", key: "parent_phone", width: 16 },
      { header: "สถานะ", key: "status", width: 16 },
    ];

    const [{ data, error }, { data: staysRaw }] = await Promise.all([
      supabase
        .from("students")
        .select(
          "id, student_code, first_name, last_name, nickname, religious_grade, general_grade, grade_level, classroom, phone, parent_name, parent_phone, status"
        )
        .order("student_code", { ascending: true })
        .limit(5000),
      supabase
        .from("student_stays")
        .select("student_id, dormitory_id, dormitories(code, name), rooms(code)")
        .eq("status", "active"),
    ]);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const stayMap = new Map<
      string,
      { dormitory_id: string; dormLabel: string; roomCode: string }
    >();
    for (const st of staysRaw ?? []) {
      const dorm = Array.isArray(st.dormitories) ? st.dormitories[0] : st.dormitories;
      const room = Array.isArray(st.rooms) ? st.rooms[0] : st.rooms;
      if (!stayMap.has(st.student_id)) {
        stayMap.set(st.student_id, {
          dormitory_id: st.dormitory_id,
          dormLabel: dorm ? `${dorm.code} - ${dorm.name}` : "-",
          roomCode: room?.code ?? "-",
        });
      }
    }

    for (const s of data ?? []) {
      const stay = stayMap.get(s.id);
      if (dormitoryId && stay?.dormitory_id !== dormitoryId) continue;

      sheet.addRow({
        code: sanitizeCsvCell(s.student_code),
        name: sanitizeCsvCell(`${s.first_name} ${s.last_name}`.trim()),
        nick: sanitizeCsvCell(s.nickname ?? ""),
        religious_grade: sanitizeCsvCell(s.religious_grade ?? ""),
        general_grade: sanitizeCsvCell(s.general_grade ?? ""),
        legacy_grade: sanitizeCsvCell(
          [s.grade_level, s.classroom].filter(Boolean).join(" / ")
        ),
        dorm: sanitizeCsvCell(stay?.dormLabel ?? "ยังไม่ได้จัดห้อง"),
        room: sanitizeCsvCell(stay ? `ห้อง ${stay.roomCode}` : "ยังไม่ได้จัดห้อง"),
        phone: sanitizeCsvCell(s.phone ?? ""),
        parent: sanitizeCsvCell(s.parent_name ?? ""),
        parent_phone: sanitizeCsvCell(s.parent_phone ?? ""),
        status: s.status,
      });
      rowCount++;
    }
    sheet.getRow(1).font = { bold: true };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: dormitoryId || null,
    action: "report.export.excel",
    entityType: "reports",
    metadata: { type, dateFrom, dateTo, rowCount },
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `asrama-${type}-${dateFrom}.xlsx`;

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
