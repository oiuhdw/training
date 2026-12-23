import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../js/lock.js';
const pics = () => [new Blob(['bild eins']), new Blob(['bild zwei'])];
test('Bilder sind verschlüsselt und nur mit richtigem Code lesbar', async () => {
  const { lock, key } = await K.create('123456', 1000), s = await K.seal(pics(), key);
  assert.ok(K.sealed(s) && !K.sealed(pics())); assert.ok(!Buffer.from(s[0].ct).toString().includes('bild'));
  assert.equal(await K.open(lock, '123457'), null);
  const o = await K.unseal(s, await K.open(lock, '123456')); assert.equal(await o[1].text(), 'bild zwei');
});
test('Code ändern: alte Bilder bleiben lesbar, alter Code nicht mehr gültig', async () => {
  const { lock, key } = await K.create('123456', 1000), s = await K.seal(pics(), key), l2 = await K.recode(lock, '123456', '654321');
  assert.equal(await K.recode(lock, '000000', '654321'), null); assert.equal(await K.open(l2, '123456'), null);
  assert.equal(await (await K.unseal(s, await K.open(l2, '654321')))[0].text(), 'bild eins');
});
test('Codeform und Wartezeiten', () => { assert.ok(K.validCode('012345')); assert.ok(!K.validCode('12345') && !K.validCode('12345a')); assert.equal(K.pause(4), 0); assert.equal(K.pause(5), 30000); assert.equal(K.pause(6), 60000); assert.equal(K.pause(50), 900000); });
