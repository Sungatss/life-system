import assert from 'node:assert/strict';
import test from 'node:test';
import { BOSS_MAX_HP, bossHp } from './examBoss.js';

const base = { midterm_done: false, exam_done: false, study_plan: '' };

test('a fresh discipline has full health', () => {
  assert.equal(bossHp(base), BOSS_MAX_HP);
});

test('plan, midterm 2 and exam each deal damage until defeated', () => {
  const plan = 'Week 1: chapters 1-3, practice tests';
  assert.equal(bossHp({ ...base, study_plan: plan }), 80);
  assert.equal(bossHp({ ...base, study_plan: plan, midterm_done: true }), 50);
  assert.equal(bossHp({ ...base, study_plan: plan, midterm_done: true, exam_done: true }), 0);
});

test('a too-short plan does not count, and the live draft overrides the saved plan', () => {
  assert.equal(bossHp({ ...base, study_plan: 'todo' }), 100);
  assert.equal(bossHp({ ...base, study_plan: '' }, 'A proper plan with enough detail'), 80);
});
