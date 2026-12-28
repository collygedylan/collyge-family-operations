import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { inventoryAccess, allowRequest } from '../server/access.mjs';

const host = '192.168.10.10';
const interfaces = { wifi: [{ family: 'IPv4', internal: false, address: host }] };

test('Wi-Fi is opt-in and requires a private, assigned interface and separate password', () => {
  assert.equal(inventoryAccess({}, interfaces).host, '127.0.0.1');
  assert.throws(() => inventoryAccess({ INVENTORY_LAN_HOST: host }, interfaces), /PASSWORD/);
  for (const address of ['0.0.0.0', '203.0.113.1', '192.168.10.11']) {
    const env = { INVENTORY_LAN_HOST: address, INVENTORY_LAN_PASSWORD: randomUUID() };
    assert.throws(() => inventoryAccess(env, interfaces), /private/);
  }
});

test('Wi-Fi protects assets and API requests against missing credentials and foreign origins', () => {
  const password = randomUUID();
  const access = inventoryAccess({ INVENTORY_LAN_HOST: host, INVENTORY_LAN_PASSWORD: password }, interfaces);
  const authority = host + ':4173';
  const authorization = 'Basic ' + Buffer.from('inventory:' + password).toString('base64');
  function status(headers) {
    const req = { socket: { localPort: 4173 }, headers: { host: authority, ...headers } };
    let rejected;
    const response = { writeHead: code => ({ end() { rejected = code; } }) };
    return allowRequest(req, response, access) ? 200 : rejected;
  }
  assert.equal(status({}), 401);
  assert.equal(status({ authorization: 'x'.repeat(authorization.length) }), 401);
  assert.equal(status({ authorization, host: 'other.invalid' }), 403);
  assert.equal(status({ authorization, origin: 'http://other.invalid' }), 403);
  assert.equal(status({ authorization, origin: 'http://' + authority }), 200);
})
