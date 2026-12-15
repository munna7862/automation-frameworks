import AxeBuilder from '@axe-core/playwright';
import { test as base, Page, TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import KnownDefects from '../../config/a11y-known-defects.json';

/** WCAG tag set every scan runs with (Sprint 10.2, US-AF-1021). */
export const A11Y_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Impacts that fail a scan. `moderate` and `minor` are reported only. */
export const A11Y_BLOCKING_IMPACTS = ['critical', 'serious'];

/** Where per-test summaries land; `npm run a11y:summary` merges them into a11y-summary.json. */
export const A11Y_SUMMARY_DIR = path.resolve(__dirname, '../../../reports/a11y/scans');

export interface A11yScanOptions {
  /** CSS selectors to limit the scan to. */
  include?: string[];
  /** CSS selectors to leave out of the scan. */
  exclude?: string[];
  /** Rule ids to switch off for this scan. Say why at the call site. */
  disableRules?: string[];
}

export interface A11yViolationSummary {
  rule: string;
  impact: string;
  help: string;
  helpUrl: string;
  nodes: number;
  targets: string[];
}

export interface A11yScanResult {
  name: string;
  url: string;
  violations: A11yViolationSummary[];
  /** Critical/serious violations that are not on the known-defects list. These fail. */
  blocking: A11yViolationSummary[];
  /** Critical/serious violations on the known-defects list. Reported, not failing. */
  known: A11yViolationSummary[];
}

/** True when this node of `rule` matches an entry in a11y-known-defects.json. */
export function isKnownDefect(rule: string, target: string): boolean {
  return KnownDefects.defects.some(
    (d) => d.rule === rule && d.selectors.some((fragment) => target.includes(fragment))
  );
}

export class A11yScanner {
  private readonly results: A11yScanResult[] = [];

  constructor(
    private readonly page: Page,
    private readonly testInfo: TestInfo
  ) {}

  /**
   * Runs `fn` with CSS animations and transitions finished. BuggyBooks fades panels in
   * (the notification centre's slideUpFade), and axe measures colour contrast on the
   * half-transparent text it sees mid-fade, which failed about 1 scan in 5 on CI.
   * The style is removed again so the rest of the test sees the page as it was.
   */
  private async withAnimationsSettled<T>(fn: () => Promise<T>): Promise<T> {
    const style = await this.page.addStyleTag({
      content:
        '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }'
    });
    try {
      // Let the browser apply the style and finish any running animation.
      await this.page.evaluate(
        () =>
          new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      );
      return await fn();
    } finally {
      await style.evaluate((el) => (el as Element).remove()).catch(() => undefined);
    }
  }

  /**
   * Runs axe with the WCAG 2.x A/AA tags on the current page state, attaches the full
   * axe JSON to the report, and returns the violations. Use `expectNoBlocking` to fail.
   */
  public async scan(name: string, options: A11yScanOptions = {}): Promise<A11yScanResult> {
    let builder = new AxeBuilder({ page: this.page }).withTags(A11Y_WCAG_TAGS);
    for (const selector of options.include ?? []) builder = builder.include(selector);
    for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
    if (options.disableRules?.length) builder = builder.disableRules(options.disableRules);

    const axe = await this.withAnimationsSettled(() => builder.analyze());
    const summarize = (
      v: (typeof axe.violations)[number],
      nodes: (typeof axe.violations)[number]['nodes']
    ): A11yViolationSummary => ({
      rule: v.id,
      impact: v.impact ?? 'unknown',
      help: v.help,
      helpUrl: v.helpUrl,
      nodes: nodes.length,
      targets: nodes.slice(0, 5).map((n) => n.target.join(' '))
    });
    const violations = axe.violations.map((v) => summarize(v, v.nodes));

    // Split each critical/serious violation node by node, so a new element that breaks
    // a known rule still fails even when the rule already has known offenders.
    const blocking: A11yViolationSummary[] = [];
    const known: A11yViolationSummary[] = [];
    for (const v of axe.violations) {
      if (!A11Y_BLOCKING_IMPACTS.includes(v.impact ?? '')) continue;
      const isKnown = (n: (typeof v.nodes)[number]) => isKnownDefect(v.id, n.target.join(' '));
      const newNodes = v.nodes.filter((n) => !isKnown(n));
      const knownNodes = v.nodes.filter(isKnown);
      if (newNodes.length) blocking.push(summarize(v, newNodes));
      if (knownNodes.length) known.push(summarize(v, knownNodes));
    }

    const result: A11yScanResult = { name, url: this.page.url(), violations, blocking, known };
    this.results.push(result);

    for (const k of known) {
      this.testInfo.annotations.push({
        type: 'a11y-known-defect',
        description: `${name}: ${k.rule} [${k.impact}] on ${k.nodes} node(s), see a11y-known-defects.json`
      });
    }

    await this.testInfo.attach(`a11y-${name}`, {
      body: JSON.stringify(axe, null, 2),
      contentType: 'application/json'
    });
    return result;
  }

  /** One line per blocking violation: rule, impact, first selectors and help URL. */
  public static describe(result: A11yScanResult): string {
    if (result.blocking.length === 0) return `${result.name}: no critical/serious violations`;
    return [
      `${result.name} (${result.url}) has ${result.blocking.length} critical/serious violation(s):`,
      ...result.blocking.map(
        (v) =>
          `- ${v.rule} [${v.impact}] on ${v.targets.join(', ')} (${v.nodes} node(s)): ${v.helpUrl}`
      )
    ].join('\n');
  }

  /** Writes this test's scans for the a11y trend summary. */
  public async flush(): Promise<void> {
    if (this.results.length === 0) return;
    await mkdir(A11Y_SUMMARY_DIR, { recursive: true });
    const file = path.join(A11Y_SUMMARY_DIR, `${this.testInfo.testId}-${this.testInfo.retry}.json`);
    await writeFile(
      file,
      JSON.stringify(
        {
          test: this.testInfo.title,
          status: this.testInfo.status,
          scans: this.results.map((r) => ({
            page: r.name,
            url: r.url,
            violations: r.violations.map(({ rule, impact, nodes }) => ({ rule, impact, nodes })),
            knownDefects: r.known.map(({ rule, nodes }) => ({ rule, nodes }))
          }))
        },
        null,
        2
      )
    );
  }
}

export const a11yTest = base.extend<{ a11y: A11yScanner }>({
  a11y: async ({ page }, use, testInfo) => {
    const scanner = new A11yScanner(page, testInfo);
    await use(scanner);
    await scanner.flush();
  }
});
