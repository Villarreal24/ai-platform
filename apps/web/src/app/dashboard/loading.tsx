function StatCardSkeleton() {
  return (
    <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
      <div className="flex justify-between items-start mb-3">
        <div className="h-4 max-w-[120px] w-full bg-surface-overlay rounded-lg animate-pulse" />
        <div className="w-9 h-9 bg-surface-overlay rounded-xl animate-pulse" />
      </div>
      <div className="h-8 max-w-[80px] bg-surface-overlay rounded-lg animate-pulse" />
    </div>
  );
}

function RecentBookingRowSkeleton() {
  return (
    <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-surface-overlay border border-surface-border gap-3 flex-wrap sm:flex-nowrap">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-2 h-2 rounded-full bg-surface-border shrink-0 animate-pulse" />
        <div className="min-w-0 flex-1">
          <div className="h-4 max-w-[180px] bg-surface-overlay rounded-sm animate-pulse" />
          <div className="h-3 max-w-[120px] mt-1 bg-surface-overlay rounded-sm animate-pulse" />
        </div>
      </div>
      <div className="shrink-0 text-left sm:text-right w-full sm:w-auto">
        <div className="h-3 w-[72px] ml-0 sm:ml-auto bg-surface-overlay rounded-sm animate-pulse" />
        <div className="h-3 w-[48px] mt-1 ml-0 sm:ml-auto bg-surface-overlay rounded-sm animate-pulse" />
      </div>
    </div>
  );
}

function AIActivityRowSkeleton() {
  return (
    <div className="flex gap-3 py-2.5 px-3 rounded-lg bg-surface-overlay border border-surface-border">
      <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-surface-border shrink-0 mt-0.5 animate-pulse" />
      <div className="flex-1 min-w-0">
        <div className="h-4 w-full max-w-full bg-surface-overlay rounded-sm animate-pulse" />
        <div className="h-3 max-w-[64px] mt-2 bg-surface-overlay rounded-sm animate-pulse" />
      </div>
    </div>
  );
}

export default function DashboardLoading() {
  return (
    <div>
      <div className="mb-6">
        <div className="h-8 max-w-[200px] bg-surface-overlay rounded-lg animate-pulse" />
        <div className="h-4 max-w-[320px] mt-2 bg-surface-overlay rounded-lg animate-pulse" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        {[1, 2, 3, 4].map((i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-4 h-4 bg-surface-overlay rounded-sm animate-pulse" />
            <div className="h-5 w-[140px] bg-surface-overlay rounded-lg animate-pulse" />
          </div>
          <div className="flex flex-col gap-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <RecentBookingRowSkeleton key={row} />
            ))}
          </div>
        </div>

        <div className="bg-surface-raised border border-surface-border rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-4 h-4 bg-surface-overlay rounded-sm animate-pulse" />
            <div className="h-5 w-[100px] bg-surface-overlay rounded-lg animate-pulse" />
          </div>
          <div className="flex flex-col gap-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <AIActivityRowSkeleton key={row} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
