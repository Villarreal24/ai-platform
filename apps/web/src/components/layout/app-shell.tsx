import type { UserProfileDto } from "@/shared/types/auth";
import { Sidebar } from "./sidebar";
import { TopBar } from "./topbar";

interface AppShellProps {
  children: React.ReactNode;
  user: UserProfileDto;
}

export function AppShell({
  children,
  user,
}: AppShellProps): React.ReactElement {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="ml-60 flex-1 min-h-screen bg-surface-base">
        <TopBar user={user} />
        <main className="p-6 max-w-[1600px]">{children}</main>
      </div>
    </div>
  );
}
