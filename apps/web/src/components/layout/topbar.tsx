import { Bell } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/layout/user-menu";

export async function TopBar() {
  let displayName = "Demo User";
  let email = "demo@example.com";
  let initials = "DU";

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      email = user.email ?? "user@example.com";
      displayName =
        (user.user_metadata?.full_name as string) || email;

      if (user.user_metadata?.full_name) {
        const parts = (user.user_metadata.full_name as string)
          .trim()
          .split(/\s+/);
        initials =
          parts.length > 1
            ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
            : parts[0].slice(0, 2).toUpperCase();
      } else {
        initials = email.slice(0, 2).toUpperCase();
      }
    }
  } catch (err) {
    console.warn("[topbar] Failed to resolve user profile:", err);
  }

  return (
    <header className="flex h-16 items-center justify-between px-6 bg-surface-raised border-b border-surface-border sticky top-0 z-30">
      {/* Right side */}
      <div className="flex items-center gap-4 ml-auto">
        {/* Demo badge */}
        <div className="px-2.5 py-1 rounded-full bg-brand-500/15 border border-brand-500/30">
          <span className="text-xs font-medium text-brand-400">Demo Mode</span>
        </div>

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
          displayName={displayName}
          email={email}
          initials={initials}
        />
      </div>
    </header>
  );
}
