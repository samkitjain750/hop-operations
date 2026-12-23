export function getAvatarUrl(avatarPath: string | null | undefined) {
  if (!avatarPath) return null;
  return `/api/profile/avatar/${avatarPath}`;
}
