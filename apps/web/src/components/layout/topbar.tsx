import { Bell } from "lucide-react";
import type { UserProfileDto } from "@/shared/types/auth";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/layout/user-menu";

interface TopBarProps {
  user: UserProfileDto;
}

export function TopBar({ user }: TopBarProps): React.ReactElement {
  return (
    <header className="flex h-16 items-center justify-between px-6 bg-surface-raised border-b border-surface-border sticky top-0 z-30">
      {/* Right side */}
      <div className="flex items-center gap-4 ml-auto">
        {/* Notifications */}
        <Button
          variant="secondary"
          size="icon"
          disabled
          aria-label="Notifications (coming soon)"
          title="Notifications coming soon"
          className="relative"
        >
          <Bell size={18} className="text-text-secondary" />
          {/* Notification dot */}
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-brand-400" />
        </Button>

        {/* Interactive User Menu */}
        <UserMenu
          displayName={user.displayName}
          email={user.email}
          initials={user.initials}
        />
      </div>
    </header>
  );
}
