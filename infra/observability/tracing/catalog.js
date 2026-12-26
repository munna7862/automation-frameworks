import http from 'k6/http';
import { check } from 'k6';

export const options = { vus: 1, iterations: 1, thresholds: { checks: ['rate==1'] } };

export default function () {
  const response = http.get('http://127.0.0.1:14000/api/books?q=synthetic-marker', {
    redirects: 0,
    headers: {
      traceparent: `00-${__ENV.TRACE_ID}-${__ENV.PARENT_ID}-01`,
      tracestate: 'test=synthetic-marker',
      baggage: 'test=synthetic-marker'
    }
  });
  check(response, { 'catalog returned 200': (r) => r.status === 200 });
}
