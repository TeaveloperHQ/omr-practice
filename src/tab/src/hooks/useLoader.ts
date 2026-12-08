import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../api/client";

export interface Loader<T> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  reload: () => Promise<void>;
}

/**
 * `load`가 바뀔 때마다 다시 불러온다. 호출하는 쪽에서 `useCallback`으로 감싸야 한다.
 * 늦게 도착한 이전 응답은 버린다.
 */
export function useLoader<T>(load: () => Promise<T>): Loader<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const requestId = ++latest.current;
    setLoading(true);
    setError(undefined);
    try {
      const result = await load();
      if (requestId === latest.current) setData(result);
    } catch (err) {
      if (requestId === latest.current) setError(errorMessage(err));
    } finally {
      if (requestId === latest.current) setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}
