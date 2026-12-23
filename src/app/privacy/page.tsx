import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <Link href="/">
        <Button variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" />
          กลับหน้าหลัก
        </Button>
      </Link>

      <Card>
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <CardTitle className="text-xl">
            ประกาศความเป็นส่วนตัว (Privacy Notice / PDPA)
          </CardTitle>
          <p className="text-sm text-slate-500">
            Asrama Platform — ระบบบริหารจัดการหอพักนักเรียนชาย โรงเรียนประสานวิทยามูลนิธิ
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-slate-700">
          <section>
            <h3 className="font-semibold text-slate-900">1. ข้อมูลที่จัดเก็บ</h3>
            <p>
              ระบบจัดเก็บเฉพาะข้อมูลที่จำเป็นต่อการดูแลความปลอดภัยและบริหารจัดการหอพักนักเรียนชาย ได้แก่ ชื่อ-นามสกุล รหัสนักเรียน ชั้นเรียน ห้องพัก เบอร์ติดต่อฉุกเฉินของผู้ปกครอง ประวัติการเช็คชื่อกลางคืน และการลาช่วงเช้า/ค้างคืน
            </p>
          </section>
          <section>
            <h3 className="font-semibold text-slate-900">2. การควบคุมสิทธิ์และความปลอดภัย</h3>
            <p>
              ข้อมูลทั้งหมดถูกป้องกันด้วย Row Level Security (RLS) ในฐานข้อมูล PostgreSQL เพื่อให้ครูผู้ดูแลเข้าถึงได้เฉพาะหอพักที่ได้รับมอบหมายเท่านั้น มีการเข้ารหัสการรับส่งข้อมูลผ่าน HTTPS/TLS และบันทึกประวัติการเข้าถึงและการส่งออกข้อมูลใน Audit Log แบบแก้ไขไม่ได้
            </p>
          </section>
          <section>
            <h3 className="font-semibold text-slate-900">3. ระยะเวลาการจัดเก็บข้อมูล</h3>
            <p>
              ข้อมูลการเช็คชื่อและการลาจะถูกเก็บรักษาตามรอบปีการศึกษาและข้อกำหนดของสถานศึกษา ข้อมูลไฟล์แนบเก็บใน Private Storage Bucket และเข้าถึงผ่าน Signed URL ที่มีอายุจำกัดเท่านั้น
            </p>
          </section>
        </CardContent>
      </Card>
    </div>
  );
}
