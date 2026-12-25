export type UserRole = "admin" | "teacher";
export type StudentStatus =
  | "active"
  | "inactive"
  | "graduated"
  | "transferred"
  | "suspended";
export type AttendanceStatus = "present" | "absent" | "late" | "leave" | "sick";
export type LeaveType =
  | "morning"
  | "overnight"
  | "sick"
  | "home"
  | "activity"
  | "other";
export type LeaveStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "returned"
  | "cancelled";
export type NotificationSeverity = "info" | "warning" | "error" | "critical";

export interface Profile {
  id: string;
  username: string | null;
  email: string | null;
  full_name: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface Dormitory {
  id: string;
  code: string;
  name: string;
  description: string | null;
  type: "male" | "female" | "mixed";
  is_active: boolean;
}

export interface Room {
  id: string;
  dormitory_id: string;
  code: string;
  name: string | null;
  zone: string | null;
  floor: number | null;
  capacity: number;
  is_active: boolean;
}

export interface DormitoryCycle {
  id: string;
  name: string;
  academic_year: string | null;
  semester: string | null;
  start_date: string;
  end_date: string;
  status: "planned" | "active" | "closed";
}

export interface Student {
  id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  nickname: string | null;
  religious_grade: string | null;
  general_grade: string | null;
  grade_level: string | null;
  classroom: string | null;
  phone: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  address: string | null;
  medical_notes: string | null;
  status: StudentStatus;
  created_at: string;
}

export interface StudentWithStay extends Student {
  active_stay: {
    stay_id: string;
    dormitory_id: string;
    dormitory_code: string;
    dormitory_name: string;
    room_id: string;
    room_code: string;
    cycle_id: string;
    start_date: string;
  } | null;
}

export interface AuthContext {
  userId: string;
  profile: Profile;
  assignedDormitoryIds: string[];
  isAdmin: boolean;
}
