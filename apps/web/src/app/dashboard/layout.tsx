import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { toUserProfileDto } from "@/shared/types/auth";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const userProfile = toUserProfileDto(user);

  return <AppShell user={userProfile}>{children}</AppShell>;
}
