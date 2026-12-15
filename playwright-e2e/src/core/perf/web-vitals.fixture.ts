import { test as base, Page, TestInfo } from '@playwright/test';

/**
 * Core Web Vitals collector (Sprint 10.2, US-AF-1022).
 *
 * Uses the browser's own PerformanceObserver entries (the same sources the `web-vitals`
 * library reads), so no extra dependency is needed:
 * - LCP: last `largest-contentful-paint` entry
 * - FCP: `paint` entry `first-contentful-paint`
 * - TTFB: navigation entry `responseStart`
 * - CLS: largest session window of `layout-shift` entries without recent input
 *   (gap < 1 s, window < 5 s), as defined for CLS
 * - INP: longest `event` entry that has an interactionId (threshold 16 ms; an
 *   interaction faster than that reports 0)
 * Plus Chrome DevTools Protocol `Performance.getMetrics` (JS heap, layout count).
 */
export interface VitalsSample {
  lcp: number;
  fcp: number;
  ttfb: number;
  cls: number;
  inp: number | null;
  jsHeapUsedMb: number;
  layoutCount: number;
}

export type VitalsMetric = keyof VitalsSample;

export interface MeasureOptions {
  /** Number of loads; the median of each metric is reported. */
  runs?: number;
  /** A real interaction to time for INP, run after the page settles. */
  interact?: (page: Page) => Promise<void>;
  /** Waits until the page is ready to measure (for example, content is visible). */
  ready?: (page: Page) => Promise<void>;
}

const COLLECTOR = `(() => {
  if (window.__vitals) return;
  const v = { lcp: 0, fcp: 0, cls: 0, inp: null };
  let winValue = 0, winStart = 0, winLast = 0;
  const observe = (type, cb, extra) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(cb)).observe({ type, buffered: true, ...extra }); } catch (e) {}
  };
  observe('largest-contentful-paint', (e) => { v.lcp = e.renderTime || e.loadTime || e.startTime; });
  observe('paint', (e) => { if (e.name === 'first-contentful-paint') v.fcp = e.startTime; });
  observe('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    if (winValue && e.startTime - winLast < 1000 && e.startTime - winStart < 5000) {
      winValue += e.value;
    } else {
      winValue = e.value;
      winStart = e.startTime;
    }
    winLast = e.startTime;
    v.cls = Math.max(v.cls, winValue);
  });
  observe('event', (e) => { if (e.interactionId) v.inp = Math.max(v.inp || 0, e.duration); }, { durationThreshold: 16 });
  window.__vitals = v;
})();`;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export class WebVitals {
  private installed = false;

  constructor(
    private readonly page: Page,
    private readonly testInfo: TestInfo
  ) {}

  /** Installs the collector for every later navigation of this page. */
  public async install(): Promise<void> {
    if (this.installed) return;
    await this.page.addInitScript({ content: COLLECTOR });
    this.installed = true;
  }

  /**
   * Pushes the page down by inserting a block of `heightPx` at the top of <body>, the way a
   * late cookie banner or ad slot does. Used to prove the CLS budget catches real shifts.
   */
  public async simulateLateContent(heightPx: number): Promise<void> {
    await this.page.evaluate((height) => {
      const block = document.createElement('div');
      block.setAttribute('data-testid', 'cls-probe-late-content');
      block.style.height = `${height}px`;
      document.body.prepend(block);
    }, heightPx);
  }

  /** Reads the vitals of the current page so far, plus CDP heap and layout metrics. */
  public async read(): Promise<VitalsSample> {
    const vitals = await this.page.evaluate(() => {
      const w = window as unknown as {
        __vitals?: { lcp: number; fcp: number; cls: number; inp: number | null };
      };
      const nav = performance.getEntriesByType('navigation')[0] as
        PerformanceNavigationTiming | undefined;
      return {
        ...(w.__vitals ?? { lcp: 0, fcp: 0, cls: 0, inp: null }),
        ttfb: nav?.responseStart ?? 0
      };
    });
    const cdp = await this.page.context().newCDPSession(this.page);
    try {
      await cdp.send('Performance.enable');
      const { metrics } = await cdp.send('Performance.getMetrics');
      const metric = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
      return {
        ...vitals,
        jsHeapUsedMb: Math.round((metric('JSHeapUsedSize') / 1024 / 1024) * 10) / 10,
        layoutCount: metric('LayoutCount')
      };
    } finally {
      await cdp.detach();
    }
  }

  /**
   * Loads `url` `runs` times, optionally times one interaction, and returns the median
   * of each metric. The samples and medians are attached to the report as a table.
   */
  public async measure(
    name: string,
    url: string,
    options: MeasureOptions = {}
  ): Promise<VitalsSample> {
    const runs = options.runs ?? 3;
    await this.install();
    const samples: VitalsSample[] = [];
    for (let run = 0; run < runs; run++) {
      await this.page.goto(url, { waitUntil: 'load' });
      if (options.ready) await options.ready(this.page);
      if (options.interact) {
        await options.interact(this.page);
        // Event timing entries are dispatched after the next paint.
        await this.page.evaluate(
          () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 100)))
        );
      }
      samples.push(await this.read());
    }
    const result = WebVitals.medianOf(samples);
    await this.attach(name, samples, result);
    return result;
  }

  public static medianOf(samples: VitalsSample[]): VitalsSample {
    const inps = samples.map((s) => s.inp).filter((v): v is number => v !== null);
    return {
      lcp: median(samples.map((s) => s.lcp)),
      fcp: median(samples.map((s) => s.fcp)),
      ttfb: median(samples.map((s) => s.ttfb)),
      cls: median(samples.map((s) => s.cls)),
      inp: inps.length ? median(inps) : null,
      jsHeapUsedMb: median(samples.map((s) => s.jsHeapUsedMb)),
      layoutCount: median(samples.map((s) => s.layoutCount))
    };
  }

  public async attach(name: string, samples: VitalsSample[], result: VitalsSample): Promise<void> {
    const metrics: VitalsMetric[] = [
      'lcp',
      'fcp',
      'ttfb',
      'cls',
      'inp',
      'jsHeapUsedMb',
      'layoutCount'
    ];
    const fmt = (v: number | null) => (v === null ? 'n/a' : String(Math.round(v * 1000) / 1000));
    const rows = [
      `| metric | ${samples.map((_, i) => `run ${i + 1}`).join(' | ')} | median |`,
      `| --- | ${samples.map(() => '---').join(' | ')} | --- |`,
      ...metrics.map(
        (m) => `| ${m} | ${samples.map((s) => fmt(s[m])).join(' | ')} | ${fmt(result[m])} |`
      )
    ];
    await this.testInfo.attach(`web-vitals-${name}`, {
      body: `Web Vitals: ${name}\n\n${rows.join('\n')}\n`,
      contentType: 'text/markdown'
    });
  }
}

export const webVitalsTest = base.extend<{ vitals: WebVitals }>({
  vitals: async ({ page }, use, testInfo) => {
    await use(new WebVitals(page, testInfo));
  }
});
