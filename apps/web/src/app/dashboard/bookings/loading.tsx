export default function BookingsLoading() {
  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="h-8 max-w-[200px] bg-surface-overlay rounded-lg animate-pulse" />
          <div className="h-4 max-w-[280px] mt-2 bg-surface-overlay rounded-lg animate-pulse" />
        </div>
        <div className="h-10 w-[120px] bg-surface-overlay rounded-lg animate-pulse" />
      </div>

      <div className="bg-surface-raised border border-surface-border rounded-2xl overflow-hidden">
        <div className="flex px-5 py-3 bg-surface-overlay border-b border-surface-border gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={
                i === 5
                  ? "flex-[0.5]"
                  : i === 4
                    ? "flex-[0.8]"
                    : i === 3
                      ? "flex-1"
                      : "flex-[1.5]"
              }
            >
              <div className="h-3 bg-surface-border rounded-sm animate-pulse" />
            </div>
          ))}
        </div>
        {[1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            className="flex px-5 py-3.5 gap-4 border-b border-surface-border items-center"
          >
            <div className="flex-[1.5] h-4 bg-surface-overlay rounded-sm animate-pulse" />
            <div className="flex-[1.5] h-4 bg-surface-overlay rounded-sm animate-pulse" />
            <div className="flex-1 h-8 bg-surface-overlay rounded-sm animate-pulse" />
            <div className="flex-[0.8] h-6 w-[72px] bg-surface-overlay rounded-full animate-pulse" />
            <div className="flex-[0.5] h-4 w-4 mx-auto bg-surface-overlay rounded-sm animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
