import { WebSocket, WebSocketServer } from 'ws';
import { getBallsSince, parseMatchId } from '../services/cricket.service.js';

const HEARTBEAT_INTERVAL_MS = 25000;

function parseNonNegativeInt(value) {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    return null;
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num < 0) {
    return null;
  }
  return num;
}

function formatBallEvent(matchId, ball, match = null, isReplay = false) {
  const event = {
    type: 'ball',
    seq: ball.seq,
    matchId,
    ball,
    replay: isReplay,
  };
  if (match) {
    event.match = match;
  }
  return event;
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

function closeWithError(ws, message, code = 1008) {
  sendJson(ws, { type: 'error', error: message });
  if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
    ws.close(code, message.slice(0, 120));
  }
}

export function attachWebSocketServer(httpServer, options = {}) {
  const getBallsSinceFn = options.getBallsSinceFn || getBallsSince;
  const heartbeatIntervalMs = options.heartbeatIntervalMs || HEARTBEAT_INTERVAL_MS;

  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  // Map<matchId, Set<clientState>>
  const rooms = new Map();

  function addClientToRoom(clientState) {
    let room = rooms.get(clientState.matchId);
    if (!room) {
      room = new Set();
      rooms.set(clientState.matchId, room);
    }
    room.add(clientState);
  }

  function removeClientFromRoom(clientState) {
    const room = rooms.get(clientState.matchId);
    if (!room) {
      return;
    }
    room.delete(clientState);
    if (room.size === 0) {
      rooms.delete(clientState.matchId);
    }
  }

  function broadcastBall(matchId, ball, match = null) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) {
      return 0;
    }

    const event = formatBallEvent(matchId, ball, match, false);
    const serialized = JSON.stringify(event);
    let sentCount = 0;

    for (const clientState of Array.from(room)) {
      if (clientState.ws.readyState !== WebSocket.OPEN) {
        removeClientFromRoom(clientState);
        continue;
      }

      if (!clientState.synced) {
        // Hold live events arriving during replay so replay strictly finishes first.
        clientState.pendingLiveEvents.push(event);
        continue;
      }

      if (event.seq > clientState.lastSeqSent) {
        clientState.ws.send(serialized);
        clientState.lastSeqSent = event.seq;
        sentCount += 1;
      }
    }

    return sentCount;
  }

  wss.on('connection', async (ws, req) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/ws', 'http://localhost');
    } catch {
      closeWithError(ws, 'Invalid WebSocket URL.');
      return;
    }

    const rawMatchId = parsedUrl.searchParams.get('matchId');
    const rawSince = parsedUrl.searchParams.get('since');

    const matchId = parseMatchId(rawMatchId);
    if (matchId === null) {
      closeWithError(ws, "matchId query parameter must be a positive integer or 'demo'.");
      return;
    }

    const sinceSeq = parseNonNegativeInt(rawSince);
    if (sinceSeq === null) {
      closeWithError(ws, 'since query parameter must be a non-negative integer.');
      return;
    }

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const clientState = {
      ws,
      matchId,
      synced: false,
      lastSeqSent: sinceSeq,
      pendingLiveEvents: [],
    };

    // Register BEFORE querying DB so no live events are missed while replaying.
    addClientToRoom(clientState);

    const cleanup = () => {
      clientState.pendingLiveEvents.length = 0;
      removeClientFromRoom(clientState);
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    try {
      const data = await getBallsSinceFn(matchId, sinceSeq);
      if (!data) {
        removeClientFromRoom(clientState);
        closeWithError(ws, 'Match not found.');
        return;
      }

      if (ws.readyState !== WebSocket.OPEN) {
        cleanup();
        return;
      }

      // 1. Replay all stored deliveries with seq > since in ascending order.
      for (const ball of data.balls) {
        if (ws.readyState !== WebSocket.OPEN) {
          cleanup();
          return;
        }
        if (ball.seq > clientState.lastSeqSent) {
          sendJson(ws, formatBallEvent(matchId, ball, null, true));
          clientState.lastSeqSent = ball.seq;
        }
      }

      // 2. Flush any live events buffered during replay in ascending order (no duplicates).
      if (clientState.pendingLiveEvents.length > 0) {
        clientState.pendingLiveEvents.sort((a, b) => a.seq - b.seq);
        for (const event of clientState.pendingLiveEvents) {
          if (ws.readyState !== WebSocket.OPEN) {
            cleanup();
            return;
          }
          if (event.seq > clientState.lastSeqSent) {
            sendJson(ws, event);
            clientState.lastSeqSent = event.seq;
          }
        }
        clientState.pendingLiveEvents.length = 0;
      }

      // 3. Switch client to normal live broadcast mode.
      clientState.synced = true;
    } catch (err) {
      console.error('WebSocket replay error:', err.message);
      removeClientFromRoom(clientState);
      closeWithError(ws, 'Failed to replay match events.', 1011);
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatIntervalMs);

  wss.on('close', () => {
    clearInterval(heartbeat);
    rooms.clear();
  });

  function broadcastCommentary(matchId, seq, commentary, reused = false) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) {
      return 0;
    }

    const serialized = JSON.stringify({
      type: 'commentary',
      matchId,
      seq,
      commentary,
      reused,
    });
    let sentCount = 0;

    for (const clientState of Array.from(room)) {
      if (clientState.ws.readyState !== WebSocket.OPEN) {
        removeClientFromRoom(clientState);
        continue;
      }
      if (!clientState.synced) {
        continue;
      }
      clientState.ws.send(serialized);
      sentCount += 1;
    }

    return sentCount;
  }

  function broadcastChat(matchId, message) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) {
      return 0;
    }

    const serialized = JSON.stringify({
      type: 'chat',
      matchId,
      message,
    });
    let sentCount = 0;

    for (const clientState of Array.from(room)) {
      if (clientState.ws.readyState !== WebSocket.OPEN) {
        removeClientFromRoom(clientState);
        continue;
      }
      if (!clientState.synced) {
        continue;
      }
      clientState.ws.send(serialized);
      sentCount += 1;
    }

    return sentCount;
  }

  return {
    wss,
    broadcastBall,
    broadcastCommentary,
    broadcastChat,
    getRoomSize: (matchId) => rooms.get(matchId)?.size ?? 0,
    getTotalRooms: () => rooms.size,
    close: () =>
      new Promise((resolve) => {
        clearInterval(heartbeat);
        wss.close(() => resolve());
      }),
  };
}

