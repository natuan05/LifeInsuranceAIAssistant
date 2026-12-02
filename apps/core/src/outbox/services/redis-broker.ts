import { createConnection, type Socket } from 'node:net';

export type RedisEndpoint = { host: string; port: number };

export function parseRedisUrl(url: string): RedisEndpoint {
  const parsed = new URL(url);
  if (parsed.protocol !== 'redis:') throw new Error('Unsupported Redis protocol.');
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 6379;
  if (!parsed.hostname || !Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid Redis endpoint.');
  }
  return { host: parsed.hostname, port };
}

function encodeCommand(args: string[]): Buffer {
  const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const body = Buffer.from(arg, 'utf8');
    parts.push(Buffer.from(`$${body.length}\r\n`, 'utf8'), body, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(parts);
}

type RespValue = string | number | null | RespValue[];

function parseResp(buf: Buffer, offset = 0): { value: RespValue; next: number } | null {
  if (offset >= buf.length) return null;
  const lineEnd = buf.indexOf('\r\n', offset);
  if (lineEnd < 0) return null;
  const prefix = String.fromCharCode(buf[offset]);
  const header = buf.subarray(offset + 1, lineEnd).toString('utf8');
  let cursor = lineEnd + 2;

  if (prefix === '+' || prefix === '-') {
    if (prefix === '-') throw new Error(`Redis error: ${header}`);
    return { value: header, next: cursor };
  }
  if (prefix === ':') {
    return { value: Number.parseInt(header, 10), next: cursor };
  }
  if (prefix === '$') {
    const len = Number.parseInt(header, 10);
    if (len === -1) return { value: null, next: cursor };
    if (buf.length < cursor + len + 2) return null;
    const str = buf.subarray(cursor, cursor + len).toString('utf8');
    return { value: str, next: cursor + len + 2 };
  }
  if (prefix === '*') {
    const count = Number.parseInt(header, 10);
    if (count === -1) return { value: null, next: cursor };
    const items: RespValue[] = [];
    for (let i = 0; i < count; i++) {
      const item = parseResp(buf, cursor);
      if (!item) return null;
      items.push(item.value);
      cursor = item.next;
    }
    return { value: items, next: cursor };
  }
  throw new Error(`Unsupported RESP prefix: ${prefix}`);
}

export class RedisBrokerClient {
  private readonly endpoint: RedisEndpoint;

  constructor(url: string) {
    this.endpoint = parseRedisUrl(url);
  }

  private exec(args: string[], timeoutMs = 10000): Promise<RespValue> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.endpoint.port, this.endpoint.host);
      let buffer = Buffer.alloc(0);
      let settled = false;

      const finish = (err: Error | null, value?: RespValue) => {
        if (settled) return;
        settled = true;
        socket.setTimeout(0);
        socket.destroy();
        if (err) reject(err);
        else resolve(value ?? null);
      };

      socket.setTimeout(timeoutMs, () => finish(new Error('Redis command timeout.')));
      socket.once('error', err => finish(err));
      socket.once('connect', () => { socket.write(encodeCommand(args)); });
      socket.on('data', chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        try {
          const parsed = parseResp(buffer);
          if (parsed) finish(null, parsed.value);
        } catch (err) {
          finish(err instanceof Error ? err : new Error('Redis parse error.'));
        }
      });
      socket.once('close', () => finish(new Error('Redis socket closed before response.')));
    });
  }

  async ping(): Promise<string> {
    const res = await this.exec(['PING'], 3000);
    return String(res ?? '');
  }

  async rpush(queue: string, payload: string): Promise<number> {
    const res = await this.exec(['RPUSH', queue, payload], 5000);
    return typeof res === 'number' ? res : 0;
  }

  async brpop(queue: string, timeoutSeconds = 5): Promise<string | null> {
    const res = await this.exec(['BRPOP', queue, String(timeoutSeconds)], (timeoutSeconds + 5) * 1000);
    if (Array.isArray(res) && res.length >= 2 && typeof res[1] === 'string') return res[1];
    return null;
  }

  async publish(channel: string, payload: string): Promise<number> {
    const res = await this.exec(['PUBLISH', channel, payload], 5000);
    return typeof res === 'number' ? res : 0;
  }

  subscribe(channel: string, onMessage: (payload: string) => void): () => void {
    let closed = false;
    let socket: Socket | null = null;
    let reconnectTimer: NodeJS.Timeout | undefined;

    const connect = () => {
      if (closed) return;
      socket = createConnection(this.endpoint.port, this.endpoint.host);
      let buffer = Buffer.alloc(0);

      socket.once('connect', () => {
        socket?.write(encodeCommand(['SUBSCRIBE', channel]));
      });
      socket.on('data', chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length > 0) {
          try {
            const parsed = parseResp(buffer);
            if (!parsed) break;
            buffer = buffer.subarray(parsed.next);
            if (Array.isArray(parsed.value) && parsed.value[0] === 'message' && typeof parsed.value[2] === 'string') {
              onMessage(parsed.value[2]);
            }
          } catch {
            socket?.destroy();
            break;
          }
        }
      });
      socket.once('error', () => { /* Reconnect handled on close. */ });
      socket.once('close', () => {
        socket = null;
        if (!closed) {
          reconnectTimer = setTimeout(connect, 1000);
          reconnectTimer.unref();
        }
      });
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.destroy();
    };
  }
}
