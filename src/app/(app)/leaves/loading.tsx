export default function LeavesLoading() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="กำลังโหลดรายการแจ้งลา">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-72 rounded-md bg-slate-200/60" />
        </div>
        <div className="h-9 w-36 rounded-[10px] bg-slate-200/80" />
      </div>

      <div className="flex gap-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-9 w-24 rounded-[10px] bg-slate-200/60" />
        ))}
      </div>

      <div className="h-64 rounded-[16px] border border-slate-200/70 bg-white" />
    </div>
  );
}
