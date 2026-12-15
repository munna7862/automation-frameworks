/**
 * Failure classification rules (Sprint 12.1, US-AF-1213). The same rules feed the Allure
 * `categories.json` files and the normaliser's `category` field, so both agree.
 */

export type FailureCategory = 'environment' | 'intentional-bug' | 'test-defect' | 'product-defect';

export interface CategoryRule {
  category: FailureCategory;
  /** Allure category name, as shown on the Categories tab. */
  allureName: string;
  /** Regular expression sources matched against the first error line and stack. */
  patterns: string[];
}

/** Order matters: the first rule that matches wins, and product defect is the fallback. */
export const CATEGORY_RULES: CategoryRule[] = [
  {
    category: 'environment',
    allureName: 'Environment',
    patterns: [
      'ECONNREFUSED',
      'ECONNRESET',
      '\\b50[234]\\b',
      'wait-on',
      'net::ERR_',
      'getaddrinfo',
      'socket hang up'
    ]
  },
  {
    category: 'test-defect',
    allureName: 'Test defect',
    patterns: [
      'strict mode violation',
      'locator\\.[A-Za-z]+:? Timeout',
      'TimeoutError',
      'toHaveScreenshot',
      'Screenshot comparison failed',
      'Target (page, context or browser )?(has been )?closed',
      'NoSuchElementError',
      'StaleElementReferenceError',
      'element \\(".*"\\) still not (displayed|existing)'
    ]
  },
  {
    category: 'product-defect',
    allureName: 'Product defect',
    patterns: ['expect\\(received\\)', 'AssertionError', 'expected .* to (equal|be|include)']
  }
];

export interface ClassifyInput {
  /** First error line plus stack, or empty for a passing test. */
  error: string;
  /** Test marked as a known intentional bug (annotation `intentional-bug`, or `test.fail()`). */
  intentionalBug?: boolean;
}

/** Returns the category of a failure, or undefined when there is no error to classify. */
export function classify({ error, intentionalBug }: ClassifyInput): FailureCategory | undefined {
  if (intentionalBug) return 'intentional-bug';
  if (!error.trim()) return undefined;
  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((p) => new RegExp(p, 'i').test(error))) return rule.category;
  }
  return 'product-defect';
}

/**
 * Allure `categories.json`. Allure matches `messageRegex` against the whole message and puts a
 * result in the first category that matches, so each pattern is wrapped in `(?si).*…*.`: `s`
 * so `.` crosses lines, and `i` because `classify()` ignores case too. The intentional-bug
 * category is matched on the `intentional-bug` text that the reporters put into the status
 * details.
 *
 * Product defect is the last category and matches any message, the same fallback `classify()`
 * uses. Without it, failures that match no pattern (for example Playwright's
 * `expect(locator).toHaveText` or WebdriverIO's `Expect $(…) to have text`) land in Allure's
 * built-in "Product defects" / "Test defects" groups, next to ours and under other names.
 */
export function allureCategories(): Array<Record<string, unknown>> {
  return [
    {
      name: 'Known intentional bug',
      matchedStatuses: ['failed', 'broken'],
      messageRegex: '(?s).*intentional-bug.*'
    },
    ...CATEGORY_RULES.map((rule) => ({
      name: rule.allureName,
      matchedStatuses: ['failed', 'broken'],
      messageRegex:
        rule.category === 'product-defect' ? '(?s).*' : `(?si).*(${rule.patterns.join('|')}).*`
    }))
  ];
}
