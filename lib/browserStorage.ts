/** localStorage, or null where the browser blocks it (privacy settings). */
export function browserStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
