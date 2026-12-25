export default function RoomsLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="กำลังโหลดข้อมูลหอพักและห้องพัก">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-80 rounded-md bg-slate-200/60" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-9 w-28 rounded-[10px] bg-slate-200/70" />
          ))}
        </div>
      </div>

      <div className="h-24 rounded-[16px] border border-slate-200/70 bg-white" />

      {[1, 2].map((i) => (
        <div key={i} className="space-y-4 rounded-[16px] border border-slate-200/70 bg-white p-5">
          <div className="h-6 w-64 rounded bg-slate-200/80" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((j) => (
              <div key={j} className="h-36 rounded-xl border border-slate-200/70 bg-slate-50/70" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
