import { useCallback, useEffect, useReducer } from 'react';
import { fetchEvents } from '../api';
import { ASYNC_STATUS, asyncReducer, asyncView, IDLE_STATE } from '../lib/asyncState';

const KEY = 'events';

// Loads the events the signed-in user may see; `reload` refreshes after edits.
export default function useEvents({ onError } = {}) {
  const [state, dispatch] = useReducer(asyncReducer, IDLE_STATE);

  const reload = useCallback(async () => {
    dispatch({ type: 'start', key: KEY });
    try {
      const data = await fetchEvents();
      const events = Array.isArray(data) ? data : [];
      dispatch({ type: 'resolve', key: KEY, data: events });
      return events;
    } catch (err) {
      dispatch({ type: 'reject', key: KEY, error: err.message });
      onError?.(err.message);
      return [];
    }
    // onError is a toast callback; identity changes must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const view = asyncView(state, []);
  // Before the first request starts, the list is still loading, not empty.
  return { events: view.data, loading: view.loading || state.status === ASYNC_STATUS.IDLE, error: view.error, reload };
}
