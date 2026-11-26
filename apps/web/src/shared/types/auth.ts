export interface UserProfileDto {
  displayName: string;
  email: string;
  initials: string;
}

export interface SupabaseAuthUserLike {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export function toUserProfileDto(user: SupabaseAuthUserLike): UserProfileDto {
  const email = user.email?.trim() || "user@example.com";
  const rawFullName = user.user_metadata?.full_name;
  const fullName = typeof rawFullName === "string" ? rawFullName.trim() : "";

  if (fullName) {
    const parts = fullName.split(/\s+/);
    const initials =
      parts.length > 1
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : parts[0].slice(0, 2).toUpperCase();
    return {
      displayName: fullName,
      email,
      initials,
    };
  }

  return {
    displayName: email,
    email,
    initials: email.slice(0, 2).toUpperCase(),
  };
}
