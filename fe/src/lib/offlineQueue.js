'use client';

const QUEUE_KEY = 'pegadaian_offline_queue';

export function getOfflineQueue() {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function enqueueOfflineTx(actionType, payload, scannerId = 'SCN-OFFLINE') {
  const queue = getOfflineQueue();
  const entry = {
    clientTxId: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    actionType,
    payload,
    scannerId,
    queuedAt: new Date().toISOString(),
  };
  queue.push(entry);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return entry;
}

export function clearOfflineQueue() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(QUEUE_KEY);
  }
}
