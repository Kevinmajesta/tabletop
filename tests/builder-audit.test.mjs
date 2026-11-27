import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyBuild, fixedSkillsFor, buildGroups, validateBuild } from '../dist-server/characters.js';

test('skill tetap dari species/subclass tercatat (builder menandai "sudah dimiliki")', () => {
  const b = emptyBuild();
  Object.assign(b, { classId: 'barbarian', race: 'motm:goliath' });
  assert.deepEqual(fixedSkillsFor(b), ['athletics']);
  Object.assign(b, { classId: 'monk', subclassId: 'warrior-of-mercy', level: 3, race: 'human' });
  assert.deepEqual(fixedSkillsFor(b).sort(), ['insight', 'medicine']);
});

test('Savant: spell bonus yang juga dimasukkan ke spellbook diberi pesan jelas, pilihan Savant tetap sah', () => {
  const b = emptyBuild();
  Object.assign(b, { name: 'W', classId: 'wizard', subclassId: 'evoker', level: 3, race: 'human' });
  const savant = buildGroups(b).find(g => g.key === 'subclass.savant');
  const picks = savant.options.slice(0, 2).map(o => o.id);
  b.choices['subclass.savant'] = picks;
  b.spells = [picks[0]];
  const after = buildGroups(b).find(g => g.key === 'subclass.savant');
  assert.ok(picks.every(id => after.options.some(o => o.id === id)), 'pilihan Savant tidak hilang');
  const { errors } = validateBuild(b);
  assert.ok(errors.some(e => /sudah didapat gratis dari Savant/.test(e)), errors.join(' | '));
  assert.ok(!errors.some(e => /Savant: dua spell bonus/.test(e)), 'bukan pesan "pilih opsi yang valid"');
});
