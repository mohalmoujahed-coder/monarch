import http from 'k6/http';
import { check } from 'k6';
import { SharedArray } from 'k6/data';

const fixtures = new SharedArray('fixtures', () => [JSON.parse(open(__ENV.FIXTURES))]);
const vus = Number(__ENV.VUS || 50);
const scenario = __ENV.SCENARIO || 'bootstrap';

export const options = {
  scenarios: {
    run: scenario === 'bootstrap'
      ? { executor: 'constant-vus', vus, duration: '10s', exec: 'bootstrap' }
      : { executor: 'shared-iterations', vus, iterations: vus, maxDuration: '10m', exec: scenario },
  },
};

const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };

export function bootstrap() {
  const res = http.get(`${__ENV.BASE}/api/public/bootstrap`, { headers: { Accept: 'application/json' }, timeout: '60s' });
  check(res, { 'bootstrap 200': (r) => r.status === 200 });
}

export function claim() {
  const token = fixtures[0].customers[Number(__ENV.OFFSET) + __VU - 1];
  const res = http.post(
    `${__ENV.BASE}/api/public/claims`,
    JSON.stringify({ offer: fixtures[0].offer }),
    { headers: { ...jsonHeaders, Authorization: `Bearer ${token}` }, timeout: '60s' },
  );
  check(res, { 'claim 200': (r) => r.status === 200 });
}

export function redeem() {
  const code = fixtures[0].codes[Number(__ENV.OFFSET) + __VU - 1];
  const res = http.post(
    `${__ENV.BASE}/api/merchant/redeem`,
    JSON.stringify({ code, branch_id: fixtures[0].branch_id }),
    { headers: { ...jsonHeaders, Authorization: `Bearer ${fixtures[0].merchant}` }, timeout: '60s' },
  );
  check(res, { 'redeem 200': (r) => r.status === 200 });
}
