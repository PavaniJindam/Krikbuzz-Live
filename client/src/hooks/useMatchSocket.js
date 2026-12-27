import { useEffect, useRef, useState, useCallback } from 'react';
import { buildMatchWsUrl } from '../config.js';

const MAX_RECONNECT_DELAY_MS = 15000;

export function useMatchSocket({
  matchId,
  initialSeq = 0,
  enabled = true,
  onBallEvent,
  onChatEvent,
}) {
  const [status, setStatus] = useState('idle'); // idle | connecting | live | reconnecting | disconnected
  const [lastSeq, setLastSeq] = useState(initialSeq);
  const [lastError, setLastError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);

  const lastSeqRef = useRef(initialSeq);
  const onBallEventRef = useRef(onBallEvent);
  const onChatEventRef = useRef(onChatEvent);
  const reconnectAttemptRef = useRef(0);

  useEffect(() => {
    onBallEventRef.current = onBallEvent;
  }, [onBallEvent]);

  useEffect(() => {
    onChatEventRef.current = onChatEvent;
  }, [onChatEvent]);

  useEffect(() => {
    if (initialSeq > lastSeqRef.current) {
      lastSeqRef.current = initialSeq;
      setLastSeq(initialSeq);
    }
  }, [initialSeq]);

  // Reset tracked sequence when switching to a different match
  useEffect(() => {
    lastSeqRef.current = initialSeq;
    reconnectAttemptRef.current = 0;
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const reconnectNow = useCallback(() => {
    reconnectAttemptRef.current = 0;
    setRetryToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !matchId) {
      return undefined;
    }

    let ws = null;
    let reconnectTimer = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;

      const attempt = reconnectAttemptRef.current;
      setStatus(attempt > 0 ? 'reconnecting' : 'connecting');
      setLastSeq(lastSeqRef.current);
      setLastError(null);

      const url = buildMatchWsUrl(matchId, lastSeqRef.current);
      try {
        ws = new WebSocket(url);
      } catch {
        setStatus('disconnected');
        setLastError('Could not open WebSocket connection.');
        return;
      }

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setStatus('live');
        setLastError(null);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        if (payload.type === 'error') {
          setLastError(payload.error || 'WebSocket error');
          return;
        }

        if (payload.type === 'ball' && payload.ball) {
          const eventSeq = Number(payload.seq ?? payload.ball.seq);
          if (!Number.isInteger(eventSeq) || eventSeq <= lastSeqRef.current) {
            return;
          }
          lastSeqRef.current = eventSeq;
          setLastSeq(eventSeq);
          onBallEventRef.current?.(payload);
          return;
        }

        if (payload.type === 'chat' && payload.message) {
          onChatEventRef.current?.(payload);
        }
      };

      ws.onerror = () => {
        if (disposed) return;
        setLastError('Live stream interrupted.');
      };

      ws.onclose = (event) => {
        if (disposed) return;
        // Policy violation (e.g. invalid matchId or match not found) should not spam reconnects.
        if (event.code === 1008) {
          setStatus('disconnected');
          setLastError(event.reason || 'Stream closed by server.');
          return;
        }

        const nextAttempt = reconnectAttemptRef.current + 1;
        reconnectAttemptRef.current = nextAttempt;
        const baseDelay = Math.min(1000 * 2 ** (nextAttempt - 1), MAX_RECONNECT_DELAY_MS);
        const jitter = Math.floor(Math.random() * 400);

        setStatus('reconnecting');
        reconnectTimer = setTimeout(connect, baseDelay + jitter);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [matchId, enabled, retryToken]);

  const effectiveStatus = !enabled || !matchId ? 'idle' : status;

  return {
    status: effectiveStatus,
    lastSeq,
    lastError,
    reconnectNow,
  };
}
