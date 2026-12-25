import { z } from "zod";

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(2, "กรุณากรอกชื่อผู้ใช้หรืออีเมล"),
  password: z
    .string()
    .min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"),
});

export const changePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร")
      .max(128, "รหัสผ่านยาวเกินกำหนด"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "รหัสผ่านยืนยันไม่ตรงกัน",
    path: ["confirmPassword"],
  });

export const studentSchema = z.object({
  student_code: z
    .string()
    .trim()
    .min(2, "กรุณากรอกรหัสนักเรียน")
    .max(32, "รหัสนักเรียนยาวเกินไป"),
  first_name: z.string().trim().min(1, "กรุณากรอกชื่อ"),
  last_name: z.string().trim().min(1, "กรุณากรอกนามสกุล"),
  nickname: z.string().trim().optional().nullable(),
  religious_grade: z.string().trim().max(32).optional().nullable(),
  general_grade: z.string().trim().max(32).optional().nullable(),
  grade_level: z.string().trim().optional().nullable(),
  classroom: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  parent_name: z.string().trim().optional().nullable(),
  parent_phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  medical_notes: z.string().trim().optional().nullable(),
  status: z
    .enum(["active", "inactive", "graduated", "transferred", "suspended"])
    .default("active"),
  dormitory_id: z.string().uuid().optional().nullable(),
  room_id: z.string().uuid().optional().nullable(),
  cycle_id: z.string().uuid().optional().nullable(),
});

export const bulkAssignRoomSchema = z.object({
  student_ids: z.array(z.string().uuid()).min(1, "กรุณาเลือกนักเรียนอย่างน้อย 1 คน"),
  dormitory_id: z.string().uuid("กรุณาเลือกหอพัก"),
  room_id: z.string().uuid("กรุณาเลือกห้องพัก"),
  cycle_id: z.string().uuid("กรุณาเลือกรอบหอพัก"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
  note: z.string().trim().max(300).optional().nullable(),
});

export const toggleActiveSchema = z.object({
  id: z.string().uuid(),
  is_active: z.boolean(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const permanentDeleteSchema = z.object({
  id: z.string().uuid(),
  confirm_code: z.string().trim().min(1, "กรุณาพิมพ์รหัสยืนยันให้ถูกต้อง"),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const roomSchema = z.object({
  dormitory_id: z.string().uuid("กรุณาเลือกหอพัก"),
  code: z.string().trim().min(1, "กรุณากรอกรหัสห้อง").max(20),
  name: z.string().trim().optional().nullable(),
  zone: z.string().trim().optional().nullable(),
  floor: z.coerce.number().int().min(0).max(50).optional().nullable(),
  capacity: z.coerce.number().int().min(1).max(100).default(8),
  is_active: z.boolean().default(true),
});

export const dormitorySchema = z.object({
  code: z.string().trim().min(1, "กรุณากรอกรหัสหอพัก").max(24),
  name: z.string().trim().min(1, "กรุณากรอกชื่อหอพัก").max(120),
  description: z.string().trim().optional().nullable(),
  type: z.enum(["male", "female", "mixed"]).default("male"),
  is_active: z.boolean().default(true),
});

export const cycleSchema = z
  .object({
    name: z.string().trim().min(1, "กรุณากรอกชื่อรอบหอพัก").max(120),
    academic_year: z.string().trim().optional().nullable(),
    semester: z.string().trim().optional().nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง"),
    status: z.enum(["planned", "active", "closed"]).default("active"),
  })
  .refine((d) => d.end_date >= d.start_date, {
    message: "วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น",
    path: ["end_date"],
  });

export const leaveRecordSchema = z
  .object({
    student_id: z.string().uuid("กรุณาเลือกนักเรียน"),
    dormitory_id: z.string().uuid("ไม่พบข้อมูลหอพัก"),
    student_stay_id: z.string().uuid().optional().nullable(),
    leave_type: z.enum([
      "morning",
      "overnight",
      "sick",
      "home",
      "activity",
      "other",
    ]),
    start_at: z.string().min(1, "กรุณาระบุวันเวลาเริ่มต้น"),
    expected_return_at: z.string().min(1, "กรุณาระบุวันเวลาคาดว่าจะกลับ"),
    reason: z.string().trim().min(2, "กรุณาระบุเหตุผลการลา").max(500),
    guardian_contact: z.string().trim().optional().nullable(),
    auto_approve: z.boolean().optional().default(false),
  })
  .refine(
    (d) => new Date(d.expected_return_at).getTime() > new Date(d.start_at).getTime(),
    {
      message: "เวลาคาดว่าจะกลับต้องมากกว่าเวลาเริ่มต้น",
      path: ["expected_return_at"],
    }
  );

export const transferRoomSchema = z.object({
  student_stay_id: z.string().uuid(),
  to_dormitory_id: z.string().uuid("กรุณาเลือกหอพักปลายทาง"),
  to_room_id: z.string().uuid("กรุณาเลือกห้องปลายทาง"),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const attendanceBatchSubmitSchema = z.object({
  dormitory_id: z.string().uuid(),
  cycle_id: z.string().uuid(),
  room_id: z.string().uuid(),
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expected_version: z.number().int().positive().nullable().optional(),
  idempotency_key: z.string().min(6).max(128).optional(),
  batch_note: z.string().max(500).optional().nullable(),
  submit: z.boolean().default(true),
  records: z
    .array(
      z.object({
        student_stay_id: z.string().uuid(),
        status: z.enum(["present", "absent", "late", "leave", "sick"]),
        reason: z.string().max(300).optional().nullable(),
      })
    )
    .min(1, "ไม่มีรายการนักเรียนในห้องนี้"),
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, "ชื่อผู้ใช้ต้องเป็น a-z, 0-9, ., _, - ความยาว 3-32 ตัว"),
  email: z.string().email("รูปแบบอีเมลไม่ถูกต้อง").optional().or(z.literal("")),
  full_name: z.string().trim().min(2, "กรุณากรอกชื่อ-นามสกุล"),
  phone: z.string().trim().optional().nullable(),
  role: z.enum(["admin", "teacher"]).default("teacher"),
  temporary_password: z
    .string()
    .min(8, "รหัสผ่านชั่วคราวต้องมีอย่างน้อย 8 ตัวอักษร"),
  dormitory_ids: z.array(z.string().uuid()).default([]),
});
