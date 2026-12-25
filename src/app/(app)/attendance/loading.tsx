export default function AttendanceLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="กำลังโหลดหน้าเช็กชื่อกลางคืน">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-64 rounded-md bg-slate-200/60" />
        </div>
        <div className="h-6 w-20 rounded-full bg-slate-200/70" />
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-[16px] border border-slate-200/70 bg-white p-4 sm:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-10 rounded-[10px] bg-slate-100" />
        ))}
      </div>

      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-20 rounded-[16px] border border-slate-200/70 bg-white p-4" />
        ))}
      </div>
    </div>
  );
}
