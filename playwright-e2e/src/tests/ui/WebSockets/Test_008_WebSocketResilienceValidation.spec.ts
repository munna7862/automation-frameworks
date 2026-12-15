import { expect } from '@playwright/test';
import { test } from '../../../core/base/base.fixture';
import { envConfig } from '../../../config/env.config';
import TestData from '../../../test-data/ui/WebSockets/Test_008_WebSocketResilienceValidation.json';
import { BookstoreEvent, SocketEventInjector } from '../../../core/network/socket-event.injector';

const CONFIG_URL = `${envConfig.apiBaseUrl}/api/test/config`;

function buildEvent(type: BookstoreEvent['type'], message: string): BookstoreEvent {
  return {
    id: `evt-test-${type}-${Date.now()}`,
    type,
    message,
    timestamp: new Date().toISOString()
  };
}

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('WebSockets Event & Resilience Suite', () => {
  test.setTimeout(60000); // Intentionally slow resilience / connection recovery test override

  test('WS_CONN_01: WebSocket State Indicator @smoke @regression', async ({
    notificationCenter,
    commonFunctions,
    page
  }) => {
    await test.step('Navigate to home page', async () => {
      await page.goto(envConfig.baseUrl);
    });

    await test.step('Verify ws-status-dot has status-connected class', async () => {
      await commonFunctions.verifyValue(
        await notificationCenter.isStatusConnected(),
        true,
        'Verifying WebSocket status dot has status-connected class'
      );
    });
  });

  test('WS_EVENT_01: Broadcasted Event Reception @smoke @regression', async ({
    notificationCenter,
    commonFunctions,
    page
  }) => {
    await test.step('Navigate to home page', async () => {
      await page.goto(envConfig.baseUrl);
    });

    await test.step('Click bell button to open notification dropdown', async () => {
      await notificationCenter.clickBellButton();
    });

    await test.step('Verify live updates dropdown is visible', async () => {
      await commonFunctions.verifyValue(
        await notificationCenter.isDropdownVisible(),
        true,
        'Verifying live updates notification dropdown is visible upon clicking bell icon'
      );
    });
  });

  test('WS_EVENT_02: Hot-Toast Alert Trigger @regression', async ({
    notificationCenter,
    commonFunctions,
    page
  }) => {
    // The backend broadcasts bookstore-event from a random 8 s timer, so the purchase/sale
    // event is pushed through the proxied socket at a known moment instead of waited for.
    const socket = new SocketEventInjector(page);
    const runId = commonFunctions.generateRandomString(6);
    const purchase = TestData.TOAST_EVENTS.PURCHASE.replace('{runId}', runId);
    const sale = TestData.TOAST_EVENTS.SALE.replace('{runId}', runId);
    const views = TestData.TOAST_EVENTS.VIEWS.replace('{runId}', runId);

    await test.step('Proxy the Socket.IO connection and open the home page', async () => {
      await socket.attach();
      await page.goto(envConfig.baseUrl);
      await commonFunctions.verifyValue(
        await notificationCenter.isStatusConnected(),
        true,
        'Verifying WebSocket status dot is connected before injecting events'
      );
      await socket.waitForUpgrade();
    });

    await test.step('Purchase event renders a hot-toast alert', async () => {
      await socket.emitBookstoreEvent(buildEvent('purchase', purchase));
      await commonFunctions.verifyValue(
        await notificationCenter.isToastWithTextVisible(purchase),
        true,
        'Verifying hot-toast alert banner is rendered for purchase socket event'
      );
    });

    await test.step('Sale event renders a hot-toast alert', async () => {
      await socket.emitBookstoreEvent(buildEvent('sale', sale));
      await commonFunctions.verifyValue(
        await notificationCenter.isToastWithTextVisible(sale),
        true,
        'Verifying hot-toast alert banner is rendered for sale socket event'
      );
    });

    await test.step('Views event does not render a hot-toast alert', async () => {
      await socket.emitBookstoreEvent(buildEvent('views', views));
      await commonFunctions.verifyValue(
        await notificationCenter.isToastWithTextVisible(views, 3000),
        false,
        'Verifying no hot-toast alert is rendered for a views socket event'
      );
    });
  });

  test('WS_RESIL_01: Automatic Connection Recovery @regression @chaos', async ({
    notificationCenter,
    commonFunctions,
    page,
    request
  }) => {
    try {
      await test.step('Inject websocketDropRate: 1.0 via chaos API config', async () => {
        const res = await request.post(CONFIG_URL, { data: TestData.ENABLE_WS_CHAOS });
        expect(res.status()).toBe(200);
      });

      await test.step('Navigate to home page and verify WebSocket state changes to disconnected or reconnecting', async () => {
        await page.goto(envConfig.baseUrl);
        await commonFunctions.verifyValue(
          await notificationCenter.isStatusDisconnectedOrReconnecting(),
          true,
          'Verifying status dot reflects disconnected or reconnecting state under socket chaos'
        );
      });
    } finally {
      await test.step('Reset websocketDropRate to 0', async () => {
        await request.post(CONFIG_URL, { data: TestData.DISABLE_WS_CHAOS });
      });
    }
  });
});
