export function EmailText({ email }: { email: string }) {
  const at = email.lastIndexOf('@');
  // Prefer wrapping between the local part and domain in narrow cards and tables.
  return at > 0 ? <>{email.slice(0, at)}<wbr />{email.slice(at)}</> : <>{email}</>;
}
