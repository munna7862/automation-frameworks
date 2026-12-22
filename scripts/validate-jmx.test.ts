import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateJmxText } from './validate-jmx';

const plan = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?>
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan testclass="TestPlan" testname="Synthetic"/>
    <hashTree>
      <ThreadGroup testclass="ThreadGroup" testname="Users"/>
      <hashTree>${inner}</hashTree>
    </hashTree>
  </hashTree>
</jmeterTestPlan>`;

const sampler = (name: string, domain: string, children = '') =>
  `<HTTPSamplerProxy testclass="HTTPSamplerProxy" testname="${name}">
     <stringProp name="HTTPSampler.domain">${domain}</stringProp>
   </HTTPSamplerProxy><hashTree>${children}</hashTree>`;

const assertion = '<ResponseAssertion testclass="ResponseAssertion" testname="200"/><hashTree/>';

test('a sampler with its own assertion and an inherited host passes', () => {
  assert.deepEqual(validateJmxText(plan(sampler('GET /api/books', '', assertion)), 'ok.jmx'), []);
});

test('a property-driven host passes', () => {
  const xml = plan(sampler('GET /api/books', '${__P(host,localhost)}', assertion));
  assert.deepEqual(validateJmxText(xml, 'prop.jmx'), []);
});

test('a sampler without an assertion is flagged', () => {
  const issues = validateJmxText(plan(sampler('GET /api/books', '')), 'bare.jmx');
  assert.deepEqual(
    issues.map((i) => i.rule),
    ['assertion']
  );
});

test('an assertion on the enclosing controller covers its samplers', () => {
  const xml = plan(
    `<GenericController testclass="GenericController" testname="Group"/><hashTree>${assertion}${sampler('GET /api/cart', '')}</hashTree>`
  );
  assert.deepEqual(validateJmxText(xml, 'controller.jmx'), []);
});

test('a literal host is flagged', () => {
  const issues = validateJmxText(
    plan(sampler('GET /api/books', 'buggy-books.onrender.com', assertion)),
    'host.jmx'
  );
  assert.deepEqual(
    issues.map((i) => i.rule),
    ['host']
  );
});

test('an enabled View Results Tree is flagged, a disabled one is not', () => {
  const tree = (enabled: string) =>
    `<ResultCollector guiclass="ViewResultsFullVisualizer" testclass="ResultCollector" testname="Tree" enabled="${enabled}"/><hashTree/>`;
  assert.deepEqual(
    validateJmxText(plan(tree('true')), 'l.jmx').map((i) => i.rule),
    ['listener']
  );
  assert.deepEqual(validateJmxText(plan(tree('false')), 'l.jmx'), []);
});

test('broken XML is reported', () => {
  const issues = validateJmxText('<jmeterTestPlan><hashTree>', 'broken.jmx');
  assert.equal(issues[0]?.rule, 'xml');
});
