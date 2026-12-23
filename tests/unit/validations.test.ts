import { describe, it, expect } from "vitest";
import {
  attendanceBatchSubmitSchema,
  createUserSchema,
  leaveRecordSchema,
  studentSchema,
} from "@/lib/validations";

describe("validation schemas", () => {
  it("accepts valid student payload", () => {
    const res = studentSchema.safeParse({
      student_code: "69001",
      first_name: "สมชาย",
      last_name: "ใจดี",
      status: "active",
    });
    expect(res.success).toBe(true);
  });

  it("rejects leave record where expected return <= start", () => {
    const res = leaveRecordSchema.safeParse({
      student_id: "00000000-0000-4000-8000-000000000001",
      dormitory_id: "00000000-0000-4000-8000-000000000002",
      leave_type: "morning",
      start_at: "2026-12-24T10:00:00+07:00",
      expected_return_at: "2026-12-24T09:00:00+07:00",
      reason: "พบแพทย์",
    });
    expect(res.success).toBe(false);
  });

  it("validates attendance batch submit payload", () => {
    const res = attendanceBatchSubmitSchema.safeParse({
      dormitory_id: "00000000-0000-4000-8000-000000000001",
      cycle_id: "00000000-0000-4000-8000-000000000002",
      room_id: "00000000-0000-4000-8000-000000000003",
      attendance_date: "2026-12-24",
      records: [
        {
          student_stay_id: "00000000-0000-4000-8000-000000000004",
          status: "present",
        },
      ],
    });
    expect(res.success).toBe(true);
  });

  it("enforces strong username format for managed accounts", () => {
    expect(
      createUserSchema.safeParse({
        username: "teacher_01",
        full_name: "ครูประจำหอพัก",
        role: "teacher",
        temporary_password: "StrongPassword123",
      }).success
    ).toBe(true);

    expect(
      createUserSchema.safeParse({
        username: "bad username!",
        full_name: "ครูประจำหอพัก",
        role: "teacher",
        temporary_password: "short",
      }).success
    ).toBe(false);
  });
});
