"use client";

import { useRouter } from "next/navigation";
import { User, LogOut } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

interface UserMenuProps {
  displayName: string;
  email?: string;
  initials: string;
}

export function UserMenu({ displayName, email, initials }: UserMenuProps) {
  const router = useRouter();

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.replace("/login");
      router.refresh();
    } catch (err) {
      console.warn("[user-menu] Sign out failed:", err);
      router.replace("/login");
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          aria-label="User profile menu"
          className="rounded-full bg-primary-hover text-primary-foreground not-disabled:not-aria-disabled:hover:bg-primary-active focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised"
        >
          <span className="text-sm font-semibold text-primary-foreground">{initials}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-text-primary truncate">
            {displayName}
          </span>
          {email && email !== displayName && (
            <span className="text-xs text-text-muted truncate font-normal">
              {email}
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/dashboard/settings")}>
          <User size={15} />
          <span>Profile Settings</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          className="text-error-400 [&:not([data-disabled])]:hover:text-error-300 [&:not([data-disabled])]:focus:text-error-300"
        >
          <LogOut size={15} />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
