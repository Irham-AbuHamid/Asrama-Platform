"use client";

import * as React from "react";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { PageHeader, StatCard } from "@/components/ui/stat-card";

export function ReportsClient({
  dormitories,
  defaultDate,
  totals,
}: {
  dormitories: Array<{ id: string; code: string; name: string }>;
  defaultDate: string;
  totals: { attendance: number; leaves: number; students: number };
}) {
  const [dateFrom, setDateFrom] = React.useState(defaultDate);
  const [dateTo, setDateTo] = React.useState(defaultDate);
  const [dormitoryId, setDormitoryId] = React.useState("");

  function buildUrl(type: "attendance" | "leaves" | "students") {
    const q = new URLSearchParams({ type, from: dateFrom, to: dateTo });
    if (dormitoryId) q.set("dormitoryId", dormitoryId);
    return `/api/reports/export?${q.toString()}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="รายงานและการส่งออก Excel"
        description="ทุกการส่งออกข้อมูลจะถูกบันทึกไว้ใน Audit Log เพื่อความปลอดภัย"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="no-print"
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            พิมพ์หน้า / PDF
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="บันทึกเช็คชื่อทั้งหมด"
          value={totals.attendance.toLocaleString()}
          icon={<FileSpreadsheet className="h-5 w-5" />}
          tone="info"
        />
        <StatCard
          title="บันทึกการลาทั้งหมด"
          value={totals.leaves.toLocaleString()}
          icon={<FileSpreadsheet className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="รายชื่อนักเรียนทั้งหมด"
          value={totals.students.toLocaleString()}
          icon={<FileSpreadsheet className="h-5 w-5" />}
          tone="success"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>กำหนดช่วงเวลาและหอพัก</CardTitle>
          <CardDescription>เลือกข้อมูลที่ต้องการก่อนกดส่งออกไฟล์ Excel (.xlsx)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>ตั้งแต่วันที่</Label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>ถึงวันที่</Label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>หอพัก</Label>
              <Select
                value={dormitoryId}
                onChange={(e) => setDormitoryId(e.target.value)}
              >
                <option value="">ทุกหอพักที่เข้าถึงได้</option>
                {dormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Export Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            type: "attendance" as const,
            title: "รายงานเช็คชื่อกลางคืน",
            desc: "สถานะเช็คชื่อรายวัน รายห้อง แยกสถานะ อยู่/ขาด/สาย/ลา/ป่วย",
          },
          {
            type: "leaves" as const,
            title: "รายงานการลาและค้างคืน",
            desc: "ประวัติการลาช่วงเช้า ลาค้างคืน เหตุผล และสถานะการอนุมัติ",
          },
          {
            type: "students" as const,
            title: "ทะเบียนรายชื่อนักเรียน",
            desc: "ข้อมูลนักเรียน ชั้นเรียน และเบอร์ติดต่อผู้ปกครอง (ตามสิทธิ์ RLS)",
          },
        ].map((item) => (
          <Card key={item.type} className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle className="text-base">{item.title}</CardTitle>
              <CardDescription>{item.desc}</CardDescription>
            </CardHeader>
            <CardContent>
              <a href={buildUrl(item.type)}>
                <Button variant="primary" className="w-full">
                  <Download className="h-4 w-4" />
                  ดาวน์โหลด Excel (.xlsx)
                </Button>
              </a>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
