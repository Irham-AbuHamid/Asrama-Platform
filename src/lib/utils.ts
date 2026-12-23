import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function formatThaiRole(role: string | null | undefined): string {
  switch (role) {
    case "admin":
      return "ผู้ดูแลระบบ";
    case "teacher":
      return "ครูผู้ดูแลหอพัก";
    default:
      return "ผู้ใช้งาน";
  }
}

export function formatAttendanceStatus(status: string): {
  label: string;
  variant: "success" | "danger" | "warning" | "info" | "muted";
} {
  switch (status) {
    case "present":
      return { label: "อยู่หอพัก", variant: "success" };
    case "absent":
      return { label: "ขาด", variant: "danger" };
    case "late":
      return { label: "มาสาย", variant: "warning" };
    case "leave":
      return { label: "ลา", variant: "info" };
    case "sick":
      return { label: "ป่วย", variant: "warning" };
    default:
      return { label: status, variant: "muted" };
  }
}

export function formatLeaveType(type: string): string {
  switch (type) {
    case "morning":
      return "ลาช่วงเช้า";
    case "overnight":
      return "ลาค้างคืน";
    case "sick":
      return "ลาป่วย";
    case "home":
      return "ลากลับบ้าน";
    case "activity":
      return "ลากิจกรรม";
    default:
      return "อื่นๆ";
  }
}

export function formatLeaveStatus(status: string): {
  label: string;
  variant: "success" | "danger" | "warning" | "info" | "muted";
} {
  switch (status) {
    case "pending":
      return { label: "รออนุมัติ", variant: "warning" };
    case "approved":
      return { label: "อนุมัติแล้ว", variant: "success" };
    case "returned":
      return { label: "กลับเข้าหอแล้ว", variant: "info" };
    case "rejected":
      return { label: "ไม่อนุมัติ", variant: "danger" };
    case "cancelled":
      return { label: "ยกเลิก", variant: "muted" };
    default:
      return { label: status, variant: "muted" };
  }
}

export function formatStudentStatus(status: string): {
  label: string;
  variant: "success" | "danger" | "warning" | "info" | "muted";
} {
  switch (status) {
    case "active":
      return { label: "พักอยู่ปกติ", variant: "success" };
    case "inactive":
      return { label: "พักชั่วคราว", variant: "muted" };
    case "graduated":
      return { label: "สำเร็จการศึกษา", variant: "info" };
    case "transferred":
      return { label: "ย้ายออก", variant: "warning" };
    case "suspended":
      return { label: "ระงับสิทธิ์", variant: "danger" };
    default:
      return { label: status, variant: "muted" };
  }
}
