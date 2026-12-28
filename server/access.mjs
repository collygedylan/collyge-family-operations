import { timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';

export function inventoryAccess(env, interfaces = networkInterfaces()) {
  const host = env.INVENTORY_LAN_HOST;
  if (!host) return { host: '127.0.0.1' };
  const local = Object.values(interfaces).flat().some(entry =>
    entry?.family === 'IPv4' && !entry.internal && entry.address === host);
  if (!local || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    throw Error('Set INVENTORY_LAN_HOST to an assigned private IPv4 address.');
  }
  const password = env.INVENTORY_LAN_PASSWORD;
  if (!/^[!-~]{16,128}$/.test(password ?? '')) {
    throw Error('Set a separate INVENTORY_LAN_PASSWORD of 16-128 printable ASCII characters without spaces.');
  }
  const encoded = Buffer.from('inventory:' + password).toString('base64');
  return { host, authorization: Buffer.from('Basic ' + encoded) };
}

export function allowRequest(req, res, access) {
  const port = req.socket.localPort;
  const origin = 'http://' + access.host + (port === 80 ? '' : ':' + port);
  if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin)) {
    res.writeHead(403).end();
    return false;
  }
  if (access.host === '127.0.0.1') return true;
  const supplied = Buffer.from(req.headers.authorization ?? '');
  const expected = access.authorization;
  if (expected?.length === supplied.length && timingSafeEqual(expected, supplied)) return true;
  res.writeHead(401, {
    'Cache-Control': 'no-store',
    'WWW-Authenticate': 'Basic realm="Inventory Wi-Fi"'
  }).end();
  return false;
}
