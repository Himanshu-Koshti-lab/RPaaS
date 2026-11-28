import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export type ServerEvent = { table: string; sys_id: string; number: string; state: string; operation: string };

/** Subscribes to /api/events (SSE) and invalidates the affected React Query caches. */
export function useServerEvents(enabled: boolean) {
  const qc = useQueryClient();
  const [last, setLast] = useState<ServerEvent | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource('/api/events', { withCredentials: true });
    es.onmessage = (e) => {
      const evt: ServerEvent = JSON.parse(e.data);
      setLast(evt);
      qc.invalidateQueries({ queryKey: [`${evt.table}s`] });
      qc.invalidateQueries({ queryKey: [evt.table, evt.sys_id] });
    };
    return () => es.close();
  }, [qc, enabled]);
  return last;
}
