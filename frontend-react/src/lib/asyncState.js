// One request lifecycle per hook. `key` is what the data belongs to (an event id, a filter):
// responses for any other key are stale and ignored. Documented in docs/state-machines.md.
export const ASYNC_STATUS = Object.freeze({ IDLE: 'idle', LOADING: 'loading', SUCCESS: 'success', FAILED: 'failed' });

export const IDLE_STATE = Object.freeze({ status: ASYNC_STATUS.IDLE, key: null });

export function asyncReducer(state, event) {
  switch (event.type) {
    case 'start':
      // Same key keeps the last data on screen while it reloads; a new key starts empty.
      return {
        status: ASYNC_STATUS.LOADING,
        key: event.key,
        data: state.key === event.key ? state.data : undefined
      };
    case 'resolve':
      if (state.status === ASYNC_STATUS.IDLE || event.key !== state.key) return state;
      return { status: ASYNC_STATUS.SUCCESS, key: state.key, data: event.data };
    case 'reject':
      if (state.status === ASYNC_STATUS.IDLE || event.key !== state.key) return state;
      return { status: ASYNC_STATUS.FAILED, key: state.key, error: event.error, data: state.data };
    case 'reset':
      return IDLE_STATE;
    default:
      throw new Error(`Unknown async event: ${event.type}`);
  }
}

// The flat fields the pages already read, derived from the status.
export function asyncView(state, emptyData) {
  return {
    status: state.status,
    data: state.data ?? emptyData,
    loading: state.status === ASYNC_STATUS.LOADING,
    error: state.status === ASYNC_STATUS.FAILED ? state.error : ''
  };
}
