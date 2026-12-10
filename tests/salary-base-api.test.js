import assert from 'node:assert/strict';
import { test } from 'node:test';
import { salaryCalculatorBase } from '../api_controllers/salaryCalculatorBase.js';
import { SALARY_PRESET_KEY } from '../shared/salary-calculator.js';

test('private payroll preset checks authentication, validates before writes and preserves other preferences', async () => {
  const records = new Map([['A', { unrelated: 'keep' }], ['B', { [SALARY_PRESET_KEY]: { private: 'other user' } }]]);
  const db = { from(table) {
    assert.equal(table, 'perfiles_usuario');
    return {
      select(columns) {
        assert.equal(columns, 'preferencias');
        return { eq(key, id) {
          assert.equal(key, 'id');
          return { async maybeSingle() { return { data: { preferencias: records.get(id) } }; } };
        }};
      },
      async upsert(row) { records.set(row.id, row.preferencias);return {}; },
    };
  }};
  async function call(method, body, user, write = false) {
    const res = { headers: {}, code: 0, setHeader(k,v) { this.headers[k] = v; },
      status(value) { this.code = value; return this; }, json(value) { this.value = value; return this; } };
    await salaryCalculatorBase({ method, db, body, user: user ? { id: user } : undefined }, res, write);
    assert.equal(res.headers['Cache-Control'], 'no-store');
    return res;
  }
  assert.equal((await call('GET')).code, 401);
  assert.equal((await call('POST', { preset: { month: '2026-11' } }, 'A', true)).code, 400);
  assert.deepEqual(records.get('A'), { unrelated: 'keep' });
  const saved = await call('POST', { preset: { month: '2026-11', base: { salary: 1000, contributionCap: 900, secret: 'discard' }, useCap: true }, userId: 'B' }, 'A', true);
  assert.equal(saved.code, 200);
  assert.deepEqual(saved.value, { success: true }, 'sensitive values are not stored in idempotency responses');
  assert.equal(records.get('A').unrelated, 'keep');
  const fetched = await call('GET', null, 'A');
  assert.equal(fetched.value.preset.base.salary, 1000);
  assert.equal(fetched.value.preset.base.secret, undefined);
  assert.equal((await call('POST', { preset: null }, 'A', true)).code, 200);
  assert.deepEqual(records.get('A'), { unrelated: 'keep' });
  assert.equal(records.get('B')[SALARY_PRESET_KEY].private, 'other user');
});
