import { occurrenceReference, unavailableDate } from '@gather/shared';

const storageKey = 'gather-schedule-after-sign-in';

function schedulePath(url: URL) {
  if (url.origin !== window.location.origin || url.pathname !== '/' || url.hash !== '#schedule') return;
  const date = unavailableDate.safeParse(url.searchParams.get('date'));
  const id = occurrenceReference.safeParse(url.searchParams.get('occurrence'));
  if (date.success && id.success) return '/?date=' + date.data + '&occurrence=' + encodeURIComponent(id.data) + '#schedule';
}

export function rememberSchedule(url: URL) {
  try {
    const path = schedulePath(url);
    if (path) sessionStorage.setItem(storageKey, path);
  } catch { /* Sign-in still works if storage is unavailable. */ }
}

export function takeScheduleReturn() {
  try {
    const path = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    if (path) return schedulePath(new URL(path, window.location.origin)) ?? '/';
  } catch { /* Sign-in still works if storage is unavailable. */ }
  return '/';
}
