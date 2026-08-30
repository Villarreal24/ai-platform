import { Sidebar } from "./sidebar";
import { TopBar } from "./topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="ml-60 flex-1 min-h-screen bg-surface-base">
        <TopBar />
        <main className="p-6 max-w-[1600px]">{children}</main>
      </div>
    </div>
  );
}
