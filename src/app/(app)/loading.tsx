export default function AppLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="กำลังโหลดหน้าเว็บ">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-200/80" />
          <div className="h-4 w-72 rounded-md bg-slate-200/60" />
        </div>
        <div className="flex gap-2">
          <div className="h-10 w-32 rounded-[10px] bg-slate-200/80" />
          <div className="h-10 w-28 rounded-[10px] bg-slate-200/60" />
        </div>
      </div>

      <div className="h-24 w-full rounded-[20px] bg-slate-200/70" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-[20px] border border-slate-200/70 bg-white p-5 shadow-xs">
            <div className="h-3 w-24 rounded bg-slate-200/80" />
            <div className="mt-4 h-7 w-16 rounded bg-slate-200" />
            <div className="mt-3 h-3 w-32 rounded bg-slate-200/60" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="h-64 rounded-[20px] border border-slate-200/70 bg-white lg:col-span-2" />
        <div className="h-64 rounded-[20px] border border-slate-200/70 bg-white" />
      </div>
    </div>
  );
}
