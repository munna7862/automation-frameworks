import { createHash } from 'crypto';

/**
 * Error signature (Sprint 12.1): the first meaningful error line with volatile parts
 * (URLs, uuids, hex ids, timestamps, ports, numbers) replaced, plus a short hash, so the
 * same failure groups together across runs.
 */
export function errorSignature(message: string | undefined | null): string | undefined {
  if (!message) return undefined;
  const firstLine = stripAnsi(message)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return undefined;
  const normalised = firstLine
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?\b/g, '<time>')
    .replace(/\b0x[0-9a-f]+\b|\b[0-9a-f]{12,}\b/gi, '<hex>')
    .replace(/:\d{2,5}\b/g, ':<port>')
    .replace(/\d+(\.\d+)?/g, '<n>')
    .replace(/\s+/g, ' ')
    .slice(0, 160);
  const hash = createHash('sha1').update(normalised).digest('hex').slice(0, 6);
  return `${normalised}#${hash}`;
}

export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

/** Catalog ID from a title prefix such as `API_ORD_01:` or `UI-KBD-01:`, else file::title. */
export function catalogId(title: string, file: string): string {
  const match = /^\s*([A-Z][A-Z0-9]*(?:[_-][A-Z0-9]+)+)\s*:/.exec(title);
  return match ? match[1] : `${file}::${title}`;
}
