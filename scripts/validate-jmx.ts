/**
 * JMX validation for the PR gate (Sprint 11.2, US-AF-1124).
 *
 * Checks every committed .jmx under jmeter/ (Legacy/ is skipped):
 *   1. It parses as XML.
 *   2. Every HTTPSamplerProxy has a ResponseAssertion or JSONPathAssertion in its own hashTree,
 *      or in the hashTree of a controller that wraps it.
 *   3. No hard-coded host in a sampler or HTTP Request Defaults: the domain is empty (inherited)
 *      or built from a property such as ${__P(host,localhost)}.
 *   4. No heavy listener (View Results Tree, Aggregate Report, Summary Report, ...) is enabled.
 *
 * Usage: npx tsx scripts/validate-jmx.ts [file-or-dir ...]   (default: jmeter/)
 * Exits 1 when any file breaks a rule.
 */
import * as fs from 'fs';
import * as path from 'path';
import { DOMParser, type Element } from '@xmldom/xmldom';

export interface JmxIssue {
  file: string;
  rule: 'xml' | 'assertion' | 'host' | 'listener';
  message: string;
}

const HEAVY_LISTENERS = new Set([
  'ViewResultsFullVisualizer',
  'StatVisualizer',
  'SummaryReport',
  'TableVisualizer',
  'GraphVisualizer',
  'RespTimeGraphVisualizer',
  'StatGraphVisualizer',
  'AssertionVisualizer'
]);
const ASSERTIONS = new Set(['ResponseAssertion', 'JSONPathAssertion']);
// Empty (inherited from HTTP Request Defaults) or a variable/property reference; never a literal.
const HOST_OK = /^\s*$|^\$\{[^}]+\}\s*$/;

function elementChildren(node: Element): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < node.childNodes.length; i++) {
    const c = node.childNodes[i];
    if (c.nodeType === 1) out.push(c as unknown as Element);
  }
  return out;
}

function prop(el: Element, name: string): string | undefined {
  for (const c of elementChildren(el)) {
    if (c.getAttribute('name') === name) return c.textContent ?? '';
  }
  return undefined;
}

function isEnabled(el: Element): boolean {
  return el.getAttribute('enabled') !== 'false';
}

function label(el: Element): string {
  return el.getAttribute('testname') || el.tagName;
}

/**
 * JMX stores a tree as alternating siblings: <Element/> followed by its <hashTree>.
 * Walks that structure, carrying whether an enclosing controller holds an assertion.
 */
function walk(tree: Element, file: string, issues: JmxIssue[], inheritedAssertion: boolean): void {
  const kids = elementChildren(tree);
  const levelHasAssertion =
    inheritedAssertion || kids.some((k) => ASSERTIONS.has(k.tagName) && isEnabled(k));
  for (let i = 0; i < kids.length; i++) {
    const el = kids[i];
    if (el.tagName === 'hashTree') continue;
    const next = kids[i + 1];
    const sub = next && next.tagName === 'hashTree' ? next : undefined;
    const enabled = isEnabled(el);

    if (enabled && el.tagName === 'HTTPSamplerProxy') {
      const own = sub
        ? elementChildren(sub).some((k) => ASSERTIONS.has(k.tagName) && isEnabled(k))
        : false;
      if (!own && !levelHasAssertion) {
        issues.push({
          file,
          rule: 'assertion',
          message: `sampler "${label(el)}" has no assertion`
        });
      }
    }

    if (
      enabled &&
      (el.tagName === 'HTTPSamplerProxy' || el.getAttribute('guiclass') === 'HttpDefaultsGui')
    ) {
      const domain = prop(el, 'HTTPSampler.domain') ?? '';
      if (!HOST_OK.test(domain)) {
        issues.push({
          file,
          rule: 'host',
          message: `"${label(el)}" hard-codes host "${domain}"; use \${__P(host,...)} or leave it empty`
        });
      }
    }

    if (enabled && el.tagName === 'ResultCollector') {
      const gui = el.getAttribute('guiclass') || '';
      if (HEAVY_LISTENERS.has(gui)) {
        issues.push({
          file,
          rule: 'listener',
          message: `listener "${label(el)}" (${gui}) must be enabled="false"`
        });
      }
    }

    // Only a controller's own assertions cover the samplers nested under it.
    if (sub)
      walk(
        sub,
        file,
        issues,
        enabled && el.tagName !== 'HTTPSamplerProxy' ? levelHasAssertion : false
      );
  }
}

export function validateJmxText(xml: string, file: string): JmxIssue[] {
  const issues: JmxIssue[] = [];
  let parseError = '';
  let root: Element | null = null;
  try {
    const doc = new DOMParser({
      onError: (level: string, msg: string) => {
        if (level !== 'warning' && !parseError) parseError = msg;
      }
    }).parseFromString(xml, 'text/xml');
    root = doc.documentElement as unknown as Element | null;
  } catch (err) {
    parseError = parseError || String((err as Error).message || err);
  }
  if (parseError || !root || root.tagName !== 'jmeterTestPlan') {
    issues.push({ file, rule: 'xml', message: parseError || 'not a <jmeterTestPlan> document' });
    return issues;
  }
  const top = elementChildren(root).find((c) => c.tagName === 'hashTree');
  if (top) walk(top, file, issues, false);
  return issues;
}

function collect(target: string, out: string[]): void {
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    if (target.endsWith('.jmx')) out.push(target);
    return;
  }
  for (const name of fs.readdirSync(target).sort()) {
    if (name === 'Legacy' || name === 'Results' || name === 'Reports' || name === 'node_modules')
      continue;
    collect(path.join(target, name), out);
  }
}

export function main(argv: string[]): number {
  const targets = argv.length ? argv : ['jmeter'];
  const files: string[] = [];
  for (const t of targets) collect(t, files);
  const issues = files.flatMap((f) => validateJmxText(fs.readFileSync(f, 'utf8'), f));
  for (const i of issues) console.error(`✗ [${i.rule}] ${i.file}: ${i.message}`);
  console.log(`JMX validation: ${files.length} file(s), ${issues.length} issue(s).`);
  return issues.length ? 1 : 0;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}
