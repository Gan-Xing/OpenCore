import { useEffect, useState } from 'react';

// Replace the entire result on refresh or when a different module/query is selected.
// A late response from a previous selection must never populate the current view.
export function useResource<T>(load: () => Promise<T>) {
  const [stamp, reload] = useState(0);
  const [state, set] = useState<{
    load: () => Promise<T>;
    stamp: number;
    data?: T;
    failed: boolean;
  }>();
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(load)
      .then((data) => {
        if (active) set({ load, stamp, data, failed: false });
      })
      .catch(() => {
        if (active) set({ load, stamp, failed: true });
      });
    return () => {
      active = false;
    };
  }, [stamp, load]);
  const current =
    state?.load === load && state.stamp === stamp ? state : undefined;
  return {
    data: current?.data,
    failed: current?.failed ?? false,
    loading: !current,
    retry: () => reload((n) => n + 1),
  };
}
