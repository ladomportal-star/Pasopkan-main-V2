/** Pages that run full screen without the mobile bottom navigation bar. */
export function showsBottomNav(pathname: string): boolean {
  return !(
    /^\/(login|register|staff-scan|s)(\/|$)/i.test(pathname) ||
    ["/staff-scanner", "/PskAdmin", "/admin", "/create"].includes(pathname)
  );
}
