// Each discipline is a boss: preparing and passing exams deal damage until it is defeated.
export const BOSS_MAX_HP = 100;
export const PLAN_MIN_LENGTH = 20;
export const HITS = { plan: 20, midterm_done: 30, exam_done: 50 };

export const hasPlan = (plan) => (plan || '').trim().length >= PLAN_MIN_LENGTH;

export function bossHp(discipline, plan = discipline.study_plan) {
  let damage = 0;
  if (hasPlan(plan)) damage += HITS.plan;
  if (discipline.midterm_done) damage += HITS.midterm_done;
  if (discipline.exam_done) damage += HITS.exam_done;
  return Math.max(0, BOSS_MAX_HP - damage);
}
