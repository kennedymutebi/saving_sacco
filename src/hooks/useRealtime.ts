import { useEffect, useRef } from 'react';
import { useRealtimeContext } from '../context/RealtimeContext';
import type { RealtimeEvent, RealtimeEventListener } from '../services/realtimeClient';

/**
 * Subscribe to real-time WebSocket (and updated_since fallback) events in any
 * admin component without managing socket lifecycles manually.
 */
export function useRealtime(onEvent?: RealtimeEventListener) {
  const { client, status, isConnected } = useRealtimeContext();
  const handlerRef = useRef<RealtimeEventListener | undefined>(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!onEvent) return;
    return client.subscribe((event: RealtimeEvent) => {
      handlerRef.current?.(event);
    });
  }, [client, Boolean(onEvent)]);

  return { status, isConnected };
}
