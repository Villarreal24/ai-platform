import { Bell } from "lucide-react";

export function TopBar() {
  return (
    <header className="flex h-16 items-center justify-between px-6 bg-surface-raised border-b border-surface-border sticky top-0 z-30">
      {/* Right side */}
      <div className="flex items-center gap-4 ml-auto">
        {/* Demo badge */}
        <div className="px-2.5 py-1 rounded-full bg-brand-500/15 border border-brand-500/30">
          <span className="text-xs font-medium text-brand-400">Demo Mode</span>
        </div>

        {/* Notifications */}
        <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-surface-overlay border border-surface-border cursor-pointer relative hover:bg-surface-border transition-all duration-150">
          <Bell size={18} className="text-text-secondary" />
          {/* Notification dot */}
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-brand-400" />
        </div>

        {/* Avatar */}
        <div className="flex items-center justify-center w-9 h-9 rounded-full bg-brand-600 cursor-pointer">
          <span className="text-sm font-semibold text-white">AV</span>
        </div>
      </div>
    </header>
  );
}
