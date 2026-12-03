/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { applyOmniboxPickToAddress, restoreAddressAfterBlur } from './browserChrome';

it('fills the address from an omnibox pick and survives the blur restore window', () => {
  const host = document.createElement('div');
  host.dataset.lastUrl = 'about:blank';
  const address = document.createElement('input');
  address.dataset.editing = '1';
  address.value = 'lo';

  applyOmniboxPickToAddress(host, address, 'http://localhost:9000/#/classify/structured');

  expect(address.value).toBe('http://localhost:9000/#/classify/structured');
  expect(host.dataset.lastUrl).toBe('http://localhost:9000/#/classify/structured');
  expect(address.dataset.editing).toBeUndefined();
  expect(address.dataset.pending).toBe('1');

  restoreAddressAfterBlur(host, address, document.body);
  expect(address.value).toBe('http://localhost:9000/#/classify/structured');
});

it('restores the previous URL on blur when nothing was picked', () => {
  const host = document.createElement('div');
  host.dataset.lastUrl = 'https://example.com/';
  const address = document.createElement('input');
  address.dataset.editing = '1';
  address.value = 'lo';

  restoreAddressAfterBlur(host, address, document.body);
  expect(address.value).toBe('https://example.com/');
  expect(address.dataset.editing).toBeUndefined();
});
