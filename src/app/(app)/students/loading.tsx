export default function StudentsLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="กำลังโหลดทะเบียนนักเรียน">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-32 rounded-md bg-slate-200/60" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-[10px] bg-slate-200/60" />
          <div className="h-9 w-28 rounded-[10px] bg-slate-200/60" />
          <div className="h-9 w-32 rounded-[10px] bg-slate-200/80" />
        </div>
      </div>

      <div className="h-16 rounded-[16px] border border-slate-200/70 bg-white" />

      <div className="overflow-hidden rounded-[16px] border border-slate-200/70 bg-white">
        <div className="h-11 bg-slate-50 border-b border-slate-200" />
        <div className="divide-y divide-slate-100 p-4 space-y-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-slate-100/90" />
          ))}
        </div>
      </div>
    </div>
  );
}
