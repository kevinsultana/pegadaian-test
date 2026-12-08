const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const DEFAULT_METHOD_LABELS = {
  POST: 'Memproses data...',
  PUT: 'Menyimpan perubahan...',
  PATCH: 'Memperbarui data...',
  DELETE: 'Menghapus data...',
};

let state = {
  getCount: 0,
  mutationCount: 0,
  routePending: false,
  labels: [],
};

const listeners = new Set();

function emit() {
  const snapshot = getLoadingSnapshot();
  listeners.forEach((fn) => fn(snapshot));
}

export function getLoadingSnapshot() {
  const currentLabel = state.labels[state.labels.length - 1] || null;
  return {
    getCount: state.getCount,
    mutationCount: state.mutationCount,
    routePending: state.routePending,
    isLoading: state.getCount > 0 || state.mutationCount > 0 || state.routePending,
    isMutating: state.mutationCount > 0,
    activeLabel: currentLabel || (state.mutationCount > 0 ? 'Sedang memproses...' : null),
  };
}

export function subscribeLoading(listener) {
  listeners.add(listener);
  listener(getLoadingSnapshot());
  return () => listeners.delete(listener);
}

export function startRequestLoading(method = 'GET', customLabel = null) {
  const upper = String(method || 'GET').toUpperCase();
  const isMutation = MUTATION_METHODS.has(upper);
  const label = customLabel || (isMutation ? DEFAULT_METHOD_LABELS[upper] || 'Sedang memproses...' : null);

  state = {
    ...state,
    getCount: isMutation ? state.getCount : state.getCount + 1,
    mutationCount: isMutation ? state.mutationCount + 1 : state.mutationCount,
    labels: isMutation && label ? [...state.labels, label] : state.labels,
  };
  emit();

  return { isMutation, label };
}

export function finishRequestLoading(token) {
  if (!token) return;
  const { isMutation, label } = token;

  let nextLabels = state.labels;
  if (isMutation && label) {
    const idx = state.labels.lastIndexOf(label);
    if (idx !== -1) {
      nextLabels = [...state.labels.slice(0, idx), ...state.labels.slice(idx + 1)];
    }
  }

  state = {
    ...state,
    getCount: isMutation ? state.getCount : Math.max(0, state.getCount - 1),
    mutationCount: isMutation ? Math.max(0, state.mutationCount - 1) : state.mutationCount,
    labels: nextLabels,
  };
  emit();
}

export function setRoutePending(pending) {
  if (state.routePending === Boolean(pending)) return;
  state = { ...state, routePending: Boolean(pending) };
  emit();
}

export function isMutationMethod(method = 'GET') {
  return MUTATION_METHODS.has(String(method || 'GET').toUpperCase());
}
