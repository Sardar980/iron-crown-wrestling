import type { InputState } from '../types/game';

export interface MpPlayerInfo {
  peerId: string;
  name: string;
  wrestlerId: string;
  team: number;
  ready: boolean;
  connected: boolean;
}

export interface MpRoomInfo {
  code: string;
  mode: 'lan' | 'online';
  matchType: string;
  arenaId: string;
  hostPeerId: string;
  started: boolean;
  maxPlayers: number;
  players: MpPlayerInfo[];
}

export interface MpCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected', detail?: string) => void;
  onRoomUpdate: (room: MpRoomInfo | null) => void;
  onMatchStart: (room: MpRoomInfo) => void;
  onRemoteInput: (peerId: string, input: InputState) => void;
  onStateSync: (fighters: Array<Record<string, unknown>>) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  public peerId: string | null = null;
  public reconnectToken: string | null = null;
  public room: MpRoomInfo | null = null;
  public status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private serverUrl = 'ws://localhost:8787';
  private seq = 0;
  private cb: MpCallbacks;

  constructor(cb: MpCallbacks) {
    this.cb = cb;
  }

  public connect(url: string): Promise<boolean> {
    this.serverUrl = url;
    this.disconnect();
    this.status = 'connecting';
    this.cb.onStatusChange('connecting', url);

    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            this.status = 'disconnected';
            this.cb.onStatusChange('disconnected', 'Connection timed out');
            resolve(false);
          }
        }, 4500);

        ws.onopen = () => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            this.status = 'connected';
            this.cb.onStatusChange('connected', url);
            resolve(true);
          }
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            this.handleMessage(msg);
          } catch {
            // ignore malformed
          }
        };

        ws.onerror = () => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            this.status = 'disconnected';
            this.cb.onStatusChange('disconnected', 'Server unreachable');
            resolve(false);
          }
        };

        ws.onclose = () => {
          this.status = 'disconnected';
          this.cb.onStatusChange('disconnected', 'Disconnected');
        };
      } catch {
        this.status = 'disconnected';
        this.cb.onStatusChange('disconnected', 'Invalid WebSocket URL');
        resolve(false);
      }
    });
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.room = null;
    this.status = 'disconnected';
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(mode: 'lan' | 'online', playerName: string, wrestlerId: string, matchType = 'one_on_one', arenaId = 'iron_crown_grand'): void {
    this.send({ type: 'create_room', mode, playerName, wrestlerId, matchType, arenaId, maxPlayers: 4 });
  }

  public joinRoom(code: string, playerName: string, wrestlerId: string): void {
    this.send({ type: 'join_room', code: code.toUpperCase().trim(), playerName, wrestlerId });
  }

  public quickMatch(playerName: string, wrestlerId: string): void {
    this.send({ type: 'quick_match', playerName, wrestlerId });
  }

  public reconnectRoom(code: string): void {
    if (!this.reconnectToken) return;
    this.send({ type: 'reconnect', code, reconnectToken: this.reconnectToken });
  }

  public updatePlayer(patch: { wrestlerId?: string; ready?: boolean; team?: number; matchType?: string; arenaId?: string }): void {
    this.send({ type: 'update_player', ...patch });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.room = null;
    this.cb.onRoomUpdate(null);
  }

  public sendInput(input: InputState): void {
    this.seq++;
    this.send({ type: 'input', input, seq: this.seq });
  }

  public sendStateSync(fighters: Array<Record<string, unknown>>): void {
    this.send({ type: 'state_sync', fighters });
  }

  public isHost(): boolean {
    return Boolean(this.room && this.peerId && this.room.hostPeerId === this.peerId);
  }

  private handleMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'welcome':
        this.peerId = String(msg.peerId);
        this.reconnectToken = String(msg.reconnectToken);
        break;
      case 'room_joined':
      case 'room_update':
      case 'reconnected':
        if (msg.peerId) this.peerId = String(msg.peerId);
        this.room = (msg.room as MpRoomInfo) ?? null;
        this.cb.onRoomUpdate(this.room);
        break;
      case 'match_started':
        this.room = (msg.room as MpRoomInfo) ?? this.room;
        if (this.room) this.cb.onMatchStart(this.room);
        break;
      case 'peer_input':
        if (msg.peerId && msg.input) {
          this.cb.onRemoteInput(String(msg.peerId), msg.input as InputState);
        }
        break;
      case 'state_sync':
        if (Array.isArray(msg.fighters)) {
          this.cb.onStateSync(msg.fighters as Array<Record<string, unknown>>);
        }
        break;
      case 'error':
        this.cb.onStatusChange(this.status, `MP Error: ${String(msg.reason)}`);
        break;
    }
  }
}
