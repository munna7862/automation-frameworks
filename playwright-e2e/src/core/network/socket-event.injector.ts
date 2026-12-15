import { Page, WebSocketRoute } from '@playwright/test';

/** Payload shape of the BuggyBooks `bookstore-event` Socket.IO event. */
export interface BookstoreEvent {
  id: string;
  type: 'purchase' | 'sale' | 'views' | 'stock';
  message: string;
  timestamp: string;
}

/**
 * Proxies the page's Socket.IO WebSocket to the real backend and lets a test push a
 * server event to the page at a known moment.
 *
 * Why: the backend emits `bookstore-event` from a random 8 s timer, so a test that waits
 * for a real purchase/sale event is a coin toss. Everything else still flows to and from
 * the real server; only the injected frame is synthetic.
 */
export class SocketEventInjector {
  private route?: WebSocketRoute;
  private readonly upgraded: Promise<void>;
  private markUpgraded!: () => void;

  constructor(private readonly page: Page) {
    this.upgraded = new Promise<void>((resolve) => {
      this.markUpgraded = resolve;
    });
  }

  /** Must be called before the page opens its socket (i.e. before navigation). */
  public async attach(): Promise<void> {
    await this.page.routeWebSocket(
      (url) => url.pathname.startsWith('/socket.io/'),
      (ws) => {
        const server = ws.connectToServer();
        // Setting onMessage stops auto-forwarding page -> server, so forward explicitly.
        // Server -> page frames keep flowing untouched.
        ws.onMessage((message) => {
          server.send(message);
          // Engine.IO "5" = the client has switched this connection to the WebSocket transport.
          if (message === '5') {
            this.route = ws;
            this.markUpgraded();
          }
        });
      }
    );
  }

  /** Resolves once the Socket.IO client has upgraded to the WebSocket transport. */
  public async waitForUpgrade(timeoutMs = 15000): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`Socket.IO client did not upgrade to WebSocket within ${timeoutMs} ms`)),
        timeoutMs
      );
    });
    try {
      await Promise.race([this.upgraded, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Sends a `bookstore-event` to the page as if the backend had broadcast it. */
  public async emitBookstoreEvent(event: BookstoreEvent): Promise<void> {
    await this.waitForUpgrade();
    // Engine.IO "4" (message) + Socket.IO "2" (event) on the default namespace.
    this.route!.send(`42${JSON.stringify(['bookstore-event', event])}`);
  }
}
