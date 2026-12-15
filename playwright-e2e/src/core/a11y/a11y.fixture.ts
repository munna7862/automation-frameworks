import AxeBuilder from '@axe-core/playwright';
import { test as base, Page, TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';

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
  blocking: A11yViolationSummary[];
}

export class A11yScanner {
  private readonly results: A11yScanResult[] = [];

  constructor(
    private readonly page: Page,
    private readonly testInfo: TestInfo
  ) {}

  /**
   * Runs axe with the WCAG 2.x A/AA tags on the current page state, attaches the full
   * axe JSON to the report, and returns the violations. Use `expectNoBlocking` to fail.
   */
  public async scan(name: string, options: A11yScanOptions = {}): Promise<A11yScanResult> {
    let builder = new AxeBuilder({ page: this.page }).withTags(A11Y_WCAG_TAGS);
    for (const selector of options.include ?? []) builder = builder.include(selector);
    for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
    if (options.disableRules?.length) builder = builder.disableRules(options.disableRules);

    const axe = await builder.analyze();
    const violations: A11yViolationSummary[] = axe.violations.map((v) => ({
      rule: v.id,
      impact: v.impact ?? 'unknown',
      help: v.help,
      helpUrl: v.helpUrl,
      nodes: v.nodes.length,
      targets: v.nodes.slice(0, 5).map((n) => n.target.join(' '))
    }));
    const result: A11yScanResult = {
      name,
      url: this.page.url(),
      violations,
      blocking: violations.filter((v) => A11Y_BLOCKING_IMPACTS.includes(v.impact))
    };
    this.results.push(result);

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
            violations: r.violations.map(({ rule, impact, nodes }) => ({ rule, impact, nodes }))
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
