/**
 * Failure context collector (Sprint 12.2, US-AF-1221).
 *
 * Reads a Playwright JSON report and writes one small, redacted bundle per failed test to
 * `ai-context/<test-id>.json`, for a triage model to read. At most 5 tests per run.
 *
 * Each bundle holds: the error and the first 30 lines of its stack, the test source ±20 lines
 * around the failing line, the step list, the error signature and category from Sprint 12.1,
 * the ARIA snapshot the failure hook attached (never full HTML), and the last 10 API calls from
 * `network-log.json` without headers and with bodies cut to 1 KB.
 *
 * Never included: storage state, cookies, headers, `.env`, screenshots, videos or traces.
 * The whole bundle goes through `redactString()` once more, and is cut to about 12k characters.
 *
 * Usage: npx tsx scripts/ai/collect-failure-context.ts --results <results.json> [--out ai-context]
 */
import * as fs from 'fs';
import * as path from 'path';
import { redactString } from '../../packages/playwright-utils/src/security/redact';
import { classify, FailureCategory } from '../analytics/classify';
import { catalogId, errorSignature, stripAnsi } from '../analytics/signature';

export const MAX_TESTS = 5;
export const MAX_CHARS = 12_000;
export const STACK_LINES = 30;
export const SOURCE_RADIUS = 20;
export const NETWORK_CALLS = 10;
export const BODY_LIMIT = 1024;
export const MAX_STEPS = 40;

// ---------------------------------------------------------------- Playwright JSON shapes

interface PwLocation {
  file: string;
  line: number;
  column?: number;
}
interface PwError {
  message?: string;
  stack?: string;
  value?: string;
  location?: PwLocation;
}
interface PwStep {
  title: string;
  duration?: number;
  error?: PwError;
  steps?: PwStep[];
}
interface PwAttachment {
  name: string;
  contentType?: string;
  path?: string;
  body?: string; // base64
}
interface PwResult {
  status: string;
  retry?: number;
  error?: PwError;
  errors?: PwError[];
  steps?: PwStep[];
  attachments?: PwAttachment[];
}
interface PwTest {
  projectName: string;
  status: string; // expected | unexpected | flaky | skipped
  expectedStatus: string;
  annotations?: Array<{ type: string }>;
  results: PwResult[];
}
interface PwSpec {
  title: string;
  file: string;
  line?: number;
  tests: PwTest[];
}
interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}
export interface PwReport {
  config?: { rootDir?: string };
  suites: PwSuite[];
}

// ---------------------------------------------------------------- Output shape

export interface NetworkCall {
  method: string;
  url: string;
  status?: number;
  durationMs?: number;
  failure?: string;
  requestBody?: string;
  responseBody?: string;
}

export interface FailureContext {
  schemaVersion: 1;
  testId: string;
  title: string;
  file: string;
  project: string;
  retry: number;
  category?: FailureCategory;
  errorSignature?: string;
  error: { message: string; stack: string };
  source?: { file: string; startLine: number; failingLine: number; excerpt: string };
  steps: string[];
  ariaSnapshot?: string;
  network: NetworkCall[];
  truncated: string[];
}

// ---------------------------------------------------------------- Helpers

function walkSpecs(suites: PwSuite[] | undefined, out: PwSpec[] = []): PwSpec[] {
  for (const suite of suites ?? []) {
    out.push(...(suite.specs ?? []));
    walkSpecs(suite.suites, out);
  }
  return out;
}

function firstLines(text: string, count: number): string {
  return text.split('\n').slice(0, count).join('\n');
}

function cut(text: string | null | undefined, limit: number): string | undefined {
  if (text === null || text === undefined) return undefined;
  return text.length > limit ? `${text.slice(0, limit)}… [cut ${text.length - limit} chars]` : text;
}

/** Flattens the step tree to readable lines, marking the step that failed. */
export function flattenSteps(steps: PwStep[] | undefined, depth = 0, out: string[] = []): string[] {
  for (const step of steps ?? []) {
    if (out.length >= MAX_STEPS) break;
    const mark = step.error ? ' ✗' : '';
    out.push(`${'  '.repeat(depth)}${step.title}${mark}`);
    flattenSteps(step.steps, depth + 1, out);
  }
  return out.slice(0, MAX_STEPS);
}

/** Text of an attachment, from its inline body or its file. Undefined when neither is readable. */
export function readAttachment(attachment: PwAttachment | undefined): string | undefined {
  if (!attachment) return undefined;
  if (attachment.body) return Buffer.from(attachment.body, 'base64').toString('utf-8');
  if (attachment.path) {
    try {
      return fs.readFileSync(attachment.path, 'utf-8');
    } catch {
      return undefined;
    }
  }
  return undefined;
}

interface RawNetworkEntry {
  url?: string;
  method?: string;
  durationMs?: number;
  postData?: string | null;
  response?: { status?: number; body?: string | null };
  failure?: { errorText?: string };
}

/** Last N calls, headers dropped, bodies cut to 1 KB. */
export function lastNetworkCalls(raw: string | undefined): NetworkCall[] {
  if (!raw) return [];
  let entries: RawNetworkEntry[];
  try {
    const parsed: unknown = JSON.parse(raw);
    entries = Array.isArray(parsed) ? (parsed as RawNetworkEntry[]) : [];
  } catch {
    return [];
  }
  return entries.slice(-NETWORK_CALLS).map((e) => ({
    method: e.method ?? '?',
    url: e.url ?? '?',
    status: e.response?.status,
    durationMs: e.durationMs,
    failure: e.failure?.errorText,
    requestBody: cut(e.postData, BODY_LIMIT),
    responseBody: cut(e.response?.body, BODY_LIMIT)
  }));
}

/** Source lines around the failing line, with line numbers. */
export function sourceExcerpt(
  location: PwLocation | undefined,
  rootDir: string
): FailureContext['source'] {
  if (!location?.file || !location.line) return undefined;
  const file = path.isAbsolute(location.file) ? location.file : path.join(rootDir, location.file);
  let lines: string[];
  try {
    lines = fs.readFileSync(file, 'utf-8').split('\n');
  } catch {
    return undefined;
  }
  const start = Math.max(1, location.line - SOURCE_RADIUS);
  const end = Math.min(lines.length, location.line + SOURCE_RADIUS);
  const excerpt = lines
    .slice(start - 1, end)
    .map(
      (l, i) => `${start + i === location.line ? '>' : ' '}${String(start + i).padStart(4)} | ${l}`
    )
    .join('\n');
  return {
    file: path.relative(process.cwd(), file),
    startLine: start,
    failingLine: location.line,
    excerpt
  };
}

function safeFileName(id: string): string {
  return id.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
}

/**
 * Cuts the bundle to the character cap, dropping the least useful parts first:
 * network bodies, then the ARIA snapshot, then network calls, steps, source, and the stack.
 */
export function capContext(ctx: FailureContext, maxChars = MAX_CHARS): FailureContext {
  const size = () => JSON.stringify(ctx).length;
  const shrink: Array<[string, () => boolean]> = [
    [
      'network bodies',
      () => {
        if (!ctx.network.some((c) => c.requestBody || c.responseBody)) return false;
        ctx.network = ctx.network.map(({ requestBody: _a, responseBody: _b, ...rest }) => rest);
        return true;
      }
    ],
    [
      'ariaSnapshot',
      () => {
        if (!ctx.ariaSnapshot || ctx.ariaSnapshot.length <= 1500) return false;
        ctx.ariaSnapshot = cut(ctx.ariaSnapshot, 1500);
        return true;
      }
    ],
    [
      'network',
      () => {
        if (ctx.network.length <= 3) return false;
        ctx.network = ctx.network.slice(-3);
        return true;
      }
    ],
    [
      'steps',
      () => {
        if (ctx.steps.length <= 10) return false;
        ctx.steps = ctx.steps.slice(-10);
        return true;
      }
    ],
    [
      'source',
      () => {
        if (!ctx.source || ctx.source.excerpt.length <= 1500) return false;
        ctx.source.excerpt = cut(ctx.source.excerpt, 1500) ?? '';
        return true;
      }
    ],
    [
      'stack',
      () => {
        if (ctx.error.stack.length <= 1500) return false;
        ctx.error.stack = cut(ctx.error.stack, 1500) ?? '';
        return true;
      }
    ]
  ];
  for (const [name, step] of shrink) {
    if (size() <= maxChars) break;
    if (step()) ctx.truncated.push(name);
  }
  // Last resort: cut each long text field until the whole bundle fits.
  let limit = 1000;
  while (size() > maxChars && limit >= 100) {
    ctx.ariaSnapshot = cut(ctx.ariaSnapshot, limit);
    ctx.error.message = cut(ctx.error.message, limit) ?? '';
    ctx.error.stack = cut(ctx.error.stack, limit) ?? '';
    if (ctx.source) ctx.source.excerpt = cut(ctx.source.excerpt, limit) ?? '';
    ctx.steps = ctx.steps.slice(-5).map((s) => cut(s, 200) ?? '');
    ctx.network = ctx.network.slice(-2);
    limit = Math.floor(limit / 2);
    if (!ctx.truncated.includes('all fields')) ctx.truncated.push('all fields');
  }
  return ctx;
}

const SECRET_ENV_NAME = /PASS|TOKEN|SECRET|KEY|CREDENTIAL|USER_NAME|USERNAME/i;

/**
 * Values of environment variables that look like credentials (for example the E2E user name
 * and password a staging run gets from repository secrets). Playwright step titles can quote
 * what a test typed, so these are masked wherever they appear.
 */
export function secretEnvValues(env: NodeJS.ProcessEnv = process.env): string[] {
  return Object.entries(env)
    .filter(([name, value]) => SECRET_ENV_NAME.test(name) && typeof value === 'string')
    .map(([, value]) => (value as string).trim())
    .filter((value) => value.length >= 4)
    .sort((a, b) => b.length - a.length);
}

function maskValues(text: string, values: string[]): string {
  let out = text;
  for (const value of values) out = out.split(value).join('[REDACTED_ENV]');
  return out;
}

/** Runs the second redaction pass over every string in the bundle. */
export function redactDeep<T>(value: T, secrets: string[] = secretEnvValues()): T {
  if (typeof value === 'string') return redactString(maskValues(value, secrets)) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, secrets)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactDeep(v, secrets);
    return out as T;
  }
  return value;
}

// ---------------------------------------------------------------- Main

export function collect(report: PwReport, rootDir: string): FailureContext[] {
  const contexts: FailureContext[] = [];
  for (const spec of walkSpecs(report.suites)) {
    for (const t of spec.tests) {
      if (contexts.length >= MAX_TESTS) return contexts;
      if (t.status !== 'unexpected') continue;
      const result =
        [...t.results].reverse().find((r) => r.status !== 'passed' && r.status !== 'skipped') ??
        t.results[t.results.length - 1];
      if (!result) continue;
      const err = result.error ?? result.errors?.[0] ?? {};
      const message = stripAnsi(err.message ?? err.value ?? '');
      const stack = firstLines(stripAnsi(err.stack ?? ''), STACK_LINES)
        .split(`${process.cwd()}${path.sep}`)
        .join('');
      const intentionalBug =
        t.expectedStatus === 'failed' ||
        (t.annotations ?? []).some((a) => a.type === 'intentional-bug' || a.type === 'fail');
      const aria = readAttachment(result.attachments?.find((a) => a.name === 'aria-snapshot'));
      const network = readAttachment(result.attachments?.find((a) => a.name === 'network-log'));

      const ctx: FailureContext = {
        schemaVersion: 1,
        testId: catalogId(spec.title, spec.file),
        title: spec.title,
        file: spec.file,
        project: t.projectName,
        retry: result.retry ?? 0,
        category: classify({ error: message, intentionalBug }),
        errorSignature: errorSignature(message),
        error: { message, stack },
        source: sourceExcerpt(err.location, rootDir),
        steps: flattenSteps(result.steps),
        ariaSnapshot: aria,
        network: lastNetworkCalls(network),
        truncated: []
      };
      contexts.push(capContext(redactDeep(ctx)));
    }
  }
  return contexts;
}

export function writeContexts(contexts: FailureContext[], outDir: string): string[] {
  fs.mkdirSync(outDir, { recursive: true });
  const used = new Set<string>();
  return contexts.map((ctx) => {
    let name = safeFileName(`${ctx.testId}-${ctx.project}`);
    while (used.has(name)) name = `${name}_`;
    used.add(name);
    const file = path.join(outDir, `${name}.json`);
    fs.writeFileSync(file, `${JSON.stringify(ctx, null, 2)}\n`, 'utf-8');
    return file;
  });
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (require.main === module) {
  const resultsPath = arg('results');
  if (!resultsPath) {
    console.error('Usage: collect-failure-context.ts --results <results.json> [--out ai-context]');
    process.exit(2);
  }
  const outDir = arg('out') ?? 'ai-context';
  const report = JSON.parse(fs.readFileSync(resultsPath, 'utf-8')) as PwReport;
  const rootDir = report.config?.rootDir ?? path.dirname(path.resolve(resultsPath));
  const files = writeContexts(collect(report, rootDir), outDir);
  console.log(
    files.length
      ? `Wrote ${files.length} failure context file(s) to ${outDir}/`
      : 'No failed tests, nothing to collect.'
  );
}
