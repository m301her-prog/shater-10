import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export function useApi(path, { query, skip } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(!skip);
  const [error, setError] = useState('');
  const qs = query ? JSON.stringify(query) : '';
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (skip) return;
    setLoading(true);
    setError('');
    try {
      const res = await api(path, { query });
      if (alive.current) setData(res);
    } catch (e) {
      if (alive.current) setError(e.message || 'خطأ في التحميل');
    } finally {
      if (alive.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, qs, skip]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return { data, loading, error, refresh: load, setData };
}
