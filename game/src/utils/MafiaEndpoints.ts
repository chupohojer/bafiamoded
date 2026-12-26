// These are the three encrypted game-server addresses in upstream Bafia's common/constants.ts.
// Never fall back to its separate unencrypted statistics server.
const MAFIA_GAME_ENDPOINTS = [
  'wss://dottap.com:7091',
  'wss://dottap.ru:7091',
  'wss://wap-engine.ru:7091'
] as const;
const MAFIA_OPEN_TIMEOUT = 10_000;
const MAFIA_RETRY_DELAYS = [500, 1000, 2000, 5000, 10000] as const;

export class MafiaEndpointRotation {
  private base = '';
  private urls: readonly string[] = [];
  private preferred = 0;
  private failures = 0;
  private retry = 0;
  private current = 0;

  pick(configured: string): string {
    const normalized = String(configured).trim().replace(/\/$/, '');
    if (normalized !== this.base || !this.urls.length) {
      this.base = normalized;
      const index = MAFIA_GAME_ENDPOINTS.findIndex(url => url === normalized);
      // A user's explicit custom override remains a single address; don't send its
      // credentials to the public list or replace it behind the user's back.
      this.urls = index >= 0 ? MAFIA_GAME_ENDPOINTS : [configured];
      this.preferred = Math.max(0, index);
      this.failures = this.retry = 0;
    }
    this.current = (this.preferred + this.failures) % this.urls.length;
    return this.urls[this.current];
  }

  opened() {
    this.preferred = this.current;
    this.failures = this.retry = 0;
  }

  failedToOpen() {
    this.failures++;
  }

  nextDelay() {
    return MAFIA_RETRY_DELAYS[Math.min(this.retry++, MAFIA_RETRY_DELAYS.length - 1)];
  }
}
export { MAFIA_OPEN_TIMEOUT };
