function TimelineRowSkeleton({ showLine }: { showLine: boolean }) {
  return (
    <div className="flex gap-4 py-3 relative">
      {showLine && (
        <div className="absolute left-[18px] top-[46px] bottom-[-12px] w-px bg-surface-border" />
      )}

      <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-surface-overlay border border-surface-border shrink-0 z-[1] animate-pulse" />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <div className="h-6 w-[min(100%,140px)] sm:w-[140px] max-w-full bg-surface-overlay rounded-full animate-pulse" />
          <div className="h-3 w-16 bg-surface-overlay rounded-sm animate-pulse" />
        </div>
        <div className="h-4 w-full max-w-full bg-surface-overlay rounded-sm animate-pulse" />
        <div className="h-4 w-[90%] md:w-[75%] max-w-[480px] mt-2 bg-surface-overlay rounded-sm animate-pulse" />
      </div>
    </div>
  );
}

export default function AIActivityLoading() {
  return (
    <div>
      <div className="flex items-start sm:items-center justify-between mb-6 gap-4 flex-wrap">
        <div className="flex-1 min-w-full sm:min-w-[200px]">
          <div className="h-8 max-w-[180px] bg-surface-overlay rounded-lg animate-pulse" />
          <div className="h-4 max-w-[min(100%,340px)] mt-2 bg-surface-overlay rounded-lg animate-pulse" />
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-overlay border border-surface-border shrink-0 animate-pulse">
          <div className="w-2 h-2 rounded-full bg-surface-border" />
          <div className="h-3 w-8 bg-surface-border rounded-sm" />
        </div>
      </div>

      <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
        <div className="flex flex-col gap-1">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <TimelineRowSkeleton key={i} showLine={i < 7} />
          ))}
        </div>
      </div>
    </div>
  );
}
