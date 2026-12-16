// Servidor do online: `npm run server` (porta 8787; PORT=... muda).
// Serve o jogo já compilado (dist/, de `npm run build`) e o WebSocket em /ws, na mesma porta:
// os amigos abrem http://<seu-ip>:8787, criam ou entram numa sala pelo código e jogam.
// Roda as partidas a 60 Hz com a mesma sim do jogo (Node + o mesmo binário do Jolt).
import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { acceptUpgrade, type WsConn } from './ws.ts';
import { Room, sanitizeRoomCfg, type Peer } from './room.ts';
import { NET_PORT, NET_VERSION, roomCode, type ClientMsg, type ServerMsg } from './proto.ts';

export interface NetServerOpts {
  port?: number;
  /** passos por segundo (testes aceleram) */
  hz?: number;
  /** pasta servida em / (null = nenhuma) */
  dist?: string | null;
  log?: (s: string) => void;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
};

class Client implements Peer {
  name = 'Cavaleiro';
  room: Room | null = null;
  hello = false;
  readonly ws: WsConn;
  constructor(ws: WsConn) { this.ws = ws; }
  send(m: ServerMsg) { this.ws.send(JSON.stringify(m)); }
}

export class NetServer {
  readonly http: Server;
  readonly rooms = new Map<string, Room>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;
  private acc = 0;
  private n = (Date.now() % 9973) * 7919;
  readonly hz: number;
  private readonly log: (s: string) => void;
  private readonly dist: string | null;

  constructor(opts: NetServerOpts = {}) {
    this.hz = opts.hz ?? 60;
    this.log = opts.log ?? ((s) => console.log(s));
    this.dist = opts.dist === undefined ? resolve('dist') : opts.dist;
    this.http = createServer((req, res) => void this.serveFile(req.url ?? '/', res));
    this.http.on('upgrade', (req, sock) => {
      if (!(req.url ?? '').startsWith('/ws')) { sock.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
      const ws = acceptUpgrade(req, sock);
      if (ws) this.onConn(ws);
    });
  }

  listen(port = NET_PORT): Promise<number> {
    return new Promise((ok) => this.http.listen(port, () => {
      const a = this.http.address();
      this.last = performance.now();
      this.loop();
      ok(typeof a === 'object' && a ? a.port : port);
    }));
  }

  close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const r of this.rooms.values()) r.dispose();
    this.rooms.clear();
    this.http.closeAllConnections?.();
    this.http.close();
  }

  /** Passo fixo: o relógio do servidor manda; no máximo 8 passos por volta (se engasgar, a sala só atrasa). */
  private loop() {
    const now = performance.now();
    this.acc += Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const dt = 1 / this.hz;
    let n = 0;
    while (this.acc >= dt && n < 8) {
      for (const r of this.rooms.values()) r.tick();
      this.acc -= dt; n++;
    }
    for (const r of this.rooms.values()) r.flush();
    this.timer = setTimeout(() => this.loop(), Math.max(1, Math.floor((dt - this.acc) * 1000)));
  }

  private onConn(ws: WsConn) {
    const c = new Client(ws);
    ws.onMessage = (text) => {
      let msg: ClientMsg;
      try { msg = JSON.parse(text) as ClientMsg; } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      this.onMsg(c, msg);
    };
    ws.onClose = () => {
      const r = c.room;
      if (!r) return;
      r.leave(c);
      c.room = null;
      if (r.empty) { r.dispose(); this.rooms.delete(r.code); this.log(`sala ${r.code} fechou`); }
    };
  }

  private onMsg(c: Client, msg: ClientMsg) {
    if (msg.t === 'hello') {
      if (msg.v !== NET_VERSION) { c.send({ t: 'error', msg: 'Versão diferente do servidor: atualize o jogo.' }); return; }
      c.name = String(msg.name ?? '');
      c.hello = true;
      c.send({ t: 'welcome', v: NET_VERSION });
      return;
    }
    if (!c.hello) return;
    if (msg.t === 'create' || msg.t === 'join') {
      if (c.room) this.leaveRoom(c);
      let room: Room | undefined;
      if (msg.t === 'create') {
        let code = '';
        do { this.n = (this.n * 48271 + 11) % 2147483647; code = roomCode(this.n); } while (this.rooms.has(code));
        room = new Room(code, sanitizeRoomCfg(msg.cfg ?? {}), this.n);
        this.rooms.set(code, room);
        this.log(`sala ${code} (${room.cfg.mode})`);
      } else {
        room = this.rooms.get(String(msg.code ?? '').toUpperCase().trim());
        if (!room) { c.send({ t: 'error', msg: 'Não achei essa sala.' }); return; }
      }
      const err = room.join(c, msg.loadout);
      if (err) { c.send({ t: 'error', msg: err }); if (room.empty) this.rooms.delete(room.code); return; }
      c.room = room;
      return;
    }
    if (msg.t === 'leave') { this.leaveRoom(c); return; }
    if (msg.t === 'desync') { this.log(`sala ${c.room?.code}: ${c.name} divergiu no passo ${msg.tick}`); return; }
    c.room?.onMessage(c, msg);
  }

  private leaveRoom(c: Client) {
    const r = c.room;
    if (!r) return;
    r.leave(c);
    c.room = null;
    if (r.empty) { r.dispose(); this.rooms.delete(r.code); }
  }

  private async serveFile(url: string, res: import('node:http').ServerResponse) {
    if (!this.dist) { res.writeHead(404).end(); return; }
    const path = decodeURIComponent(url.split('?')[0]);
    const rel = normalize(path).replace(/^([/\\])+/, '');
    let file = join(this.dist, rel);
    if (!file.startsWith(this.dist)) { res.writeHead(403).end(); return; }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      if (path === '/' || path === '/index.html') res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Falta o jogo compilado: rode `npm run build` antes de `npm run server`.\n');
      else res.writeHead(404).end();
    }
  }
}

// `node src/net/server.ts`
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('src/net/server.ts')) {
  const srv = new NetServer();
  const port = await srv.listen(Number(process.env.PORT) || NET_PORT);
  const { networkInterfaces } = await import('node:os');
  const ips = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a!.address);
  console.log(`Juízo de Aço: servidor na porta ${port}`);
  for (const ip of ips) console.log(`  http://${ip}:${port}`);
  console.log(`  http://localhost:${port}`);
}
