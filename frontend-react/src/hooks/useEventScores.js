import { useCallback, useEffect, useReducer } from 'react';
import { fetchContestants, fetchEventScores } from '../api';
import { asyncReducer, asyncView, IDLE_STATE } from '../lib/asyncState';

const EMPTY = { contestants: [], records: [], rankings: [], sports: { standings: [], bracket: null, topFour: [] } };

// Contestants plus recorded score sheets and standings for one event.
// Switching events clears the old event's rows, and its late responses are ignored.
export default function useEventScores(eventId, { onError } = {}) {
  const [state, dispatch] = useReducer(asyncReducer, IDLE_STATE);

  const reload = useCallback(async () => {
    if (!eventId) {
      dispatch({ type: 'reset' });
      return;
    }
    dispatch({ type: 'start', key: eventId });
    try {
      const [contestants, scores] = await Promise.all([fetchContestants(eventId), fetchEventScores(eventId)]);
      dispatch({
        type: 'resolve',
        key: eventId,
        data: {
          contestants: contestants || [],
          records: scores?.records || [],
          rankings: scores?.rankings || [],
          sports: {
            standings: scores?.sports?.standings || [],
            bracket: scores?.sports?.bracket || null,
            topFour: scores?.sports?.topFour || []
          }
        }
      });
    } catch (err) {
      dispatch({ type: 'reject', key: eventId, error: err.message });
      onError?.(err.message);
    }
    // onError is a toast callback and must not trigger refetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const view = asyncView(state, EMPTY);
  return { ...view.data, loading: view.loading, error: view.error, reload };
}
