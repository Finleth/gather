export function avatarPath(userId: string, version: string) {
  return `/api/people/${userId}/avatar/${version}`;
}
