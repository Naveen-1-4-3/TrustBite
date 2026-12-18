import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';

export interface WsBroadcastEvent {
  type:
    | 'connected'
    | 'order:created'
    | 'order:updated'
    | 'menu:updated'
    | 'inventory:updated'
    | 'hygiene:updated'
    | 'safety:updated'
    | 'waste:updated'
    | 'feedback:updated';
  payload: unknown;
  timestamp: string;
}

let wss: WebSocketServer | null = null;

export function initWebSocketServer(httpServer: HttpServer): WebSocketServer {
  wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (socket: WebSocket) => {
    const welcome: WsBroadcastEvent = {
      type: 'connected',
      payload: { activeClients: wss ? wss.clients.size : 1 },
      timestamp: new Date().toISOString(),
    };
    socket.send(JSON.stringify(welcome));

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string };
        if (msg.type === 'ping' && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });
  });

  return wss;
}

export function broadcastEvent(type: WsBroadcastEvent['type'], payload: unknown): void {
  if (!wss) return;
  const message = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  } satisfies WsBroadcastEvent);

  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

export function getActiveWsCount(): number {
  return wss ? wss.clients.size : 0;
}
