function ClientCardSkeleton() {
  return (
    <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
      <div className="flex justify-between items-start mb-3 gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="h-5 max-w-[200px] bg-surface-overlay rounded-lg animate-pulse" />
          <div className="flex items-center gap-1.5 mt-2">
            <div className="w-3 h-3 bg-surface-border rounded-sm shrink-0 animate-pulse" />
            <div className="h-3 flex-1 max-w-[220px] bg-surface-overlay rounded-sm animate-pulse" />
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            <div className="w-3 h-3 bg-surface-border rounded-sm shrink-0 animate-pulse" />
            <div className="h-3 flex-1 max-w-[160px] bg-surface-overlay rounded-sm animate-pulse" />
          </div>
        </div>
        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-surface-overlay shrink-0 animate-pulse" />
      </div>

      <div className="flex mt-3 pt-3 border-t border-surface-border justify-between items-stretch sm:items-center gap-3 flex-col sm:flex-row flex-wrap">
        <div className="flex gap-3 flex-wrap">
          {[1, 2, 3].map((col) => (
            <div key={col}>
              <div className="h-3 w-14 bg-surface-border rounded-sm mb-1 animate-pulse" />
              <div className="h-4 w-12 bg-surface-overlay rounded-sm animate-pulse" />
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          <div className="h-6 w-16 bg-surface-overlay rounded-full animate-pulse" />
          <div className="h-6 w-20 bg-surface-overlay rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );
}

export default function ClientsLoading() {
  return (
    <div>
      <div className="flex items-start md:items-center justify-between mb-6 gap-4 flex-wrap">
        <div className="flex-1 min-w-full md:min-w-[200px]">
          <div className="h-8 max-w-[160px] bg-surface-overlay rounded-lg animate-pulse" />
          <div className="h-4 max-w-[260px] mt-2 bg-surface-overlay rounded-lg animate-pulse" />
        </div>
        <div className="h-10 w-full sm:w-[140px] max-w-full bg-surface-overlay rounded-lg animate-pulse" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <ClientCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
