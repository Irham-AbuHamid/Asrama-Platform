# ER Diagram — Asrama Platform (21 Tables)

```mermaid
erDiagram
    profiles ||--o{ dormitory_user_assignments : "assigned"
    dormitories ||--o{ dormitory_user_assignments : "has"
    dormitories ||--o{ rooms : "contains"
    dormitories ||--o{ student_stays : "hosts"
    dormitory_cycles ||--o{ student_stays : "scopes"
    rooms ||--o{ student_stays : "houses"
    students ||--o{ student_stays : "stays"
    students ||--o{ room_transfers : "transfers"
    dormitories ||--o{ nightly_attendance_sessions : "runs"
    dormitory_cycles ||--o{ nightly_attendance_sessions : "for"
    nightly_attendance_sessions ||--o{ attendance_room_batches : "groups"
    rooms ||--o{ attendance_room_batches : "batched"
    attendance_room_batches ||--o{ nightly_attendance_records : "records"
    student_stays ||--o{ nightly_attendance_records : "checked"
    students ||--o{ leave_records : "requests"
    leave_records ||--o{ leave_record_events : "logs"
    leave_records ||--o{ nightly_attendance_records : "links"
    notifications ||--o{ notification_user_states : "read_state"
    profiles ||--o{ notification_user_states : "reads"
    profiles ||--o{ audit_logs : "acts"
    file_metadata ||--o{ students : "photo"
```
