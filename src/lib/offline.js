// ZYAM POS v2 — offline queue (Sell screen is the offline surface).
// Queued orders are marked unsynced until the server confirms them.
// Never blind-retry place_order (atomic) — check the Orders list before retrying.
const KEY = 'zyam-pos-offline-queue'
const listeners = new Set()
export function onQueueChange(fn) { listeners.add(fn); return () => listeners.delete(fn) }
function emit() { listeners.forEach((fn) => fn(getQueue())) }

export function getQueue() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] }
}
export function queueCount() { return getQueue().length }
export function enqueueOrder(order) {
  const q = getQueue()
  q.push({ ...order, queuedAt: new Date().toISOString(), id: `local-${Date.now()}` })
  try { localStorage.setItem(KEY, JSON.stringify(q)) } catch { /* ignore */ }
  emit()
  return q.length
}
export function dequeueOrder(localId) {
  const q = getQueue().filter((o) => o.id !== localId)
  try { localStorage.setItem(KEY, JSON.stringify(q)) } catch { /* ignore */ }
  emit()
}
export function clearQueue() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
  emit()
}
export function isOnline() { return typeof navigator === 'undefined' ? true : navigator.onLine }
