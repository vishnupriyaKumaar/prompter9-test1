// The first-time tips belong to a brand-new account only. Creating an account starts the tour on
// that device; logging out ends it. A normal sign-in, on any device, never starts it.
const KEY = 'prompter9-tour';
let memory = null; // used when the browser blocks localStorage

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null') || memory;
  } catch {
    return memory;
  }
}
function write(next) {
  memory = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* private browsing: the tour lasts until the tab closes */
  }
}

/** Call only when an account has just been created. */
export const startTour = (uid) => write({ uid, seen: {} });
/** Call when the person logs out. */
export const endTour = () => write(null);
/** Should this page's tips show for this new account? */
export function tourWants(uid, page) {
  const tour = read();
  return Boolean(uid && tour && tour.uid === uid && !tour.seen?.[page]);
}
export function tourSeen(uid, page) {
  const tour = read();
  if (uid && tour?.uid === uid) write({ ...tour, seen: { ...tour.seen, [page]: true } });
}