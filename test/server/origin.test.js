import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { originOf } from '../../src/server/messages.js';

const req = (host, headers = {}, encrypted = false) => ({ headers: { host, ...headers }, socket: { encrypted } });
const hosts = { customerHosts: ['tapetalk.duckdns.org'] };

describe('the address put in a receipt link', () => {
  it('uses PUBLIC_URL when it is set', () => {
    assert.equal(originOf(req('anything'), { publicUrl: 'https://example.test/' }), 'https://example.test');
  });
  it('is https behind a proxy that ends https', () => {
    assert.equal(originOf(req('3-110-121-3.sslip.io', { 'x-forwarded-proto': 'https' }), hosts), 'https://3-110-121-3.sslip.io');
  });
  it('points a link made on the shop address at the customer address', () => {
    assert.equal(originOf(req('tapetalk-shop.duckdns.org', { 'x-forwarded-proto': 'https' }), hosts), 'https://tapetalk.duckdns.org');
  });
  it('keeps the request host when there is no matching customer address', () => {
    assert.equal(originOf(req('localhost:3000'), hosts), 'http://localhost:3000');
    assert.equal(originOf(req('other-shop.example.org'), hosts), 'http://other-shop.example.org');
  });
});
