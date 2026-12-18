// ai.js — the Warden’s mind. It does not play at random: every legal play and
// attack is simulated on a cloned state and scored with engine.evaluate(),
// plus a few human heuristics (hold the board-clear, take lethal, prefer an
// open lane). Difficulty only changes how often it second-guesses itself.

import {
  defOf, canAfford, emptyLanes, creaturesOf, readyAttackers,
  legalAttackTargets, playCard, attack, evaluate, other, useWardenPower,
} from './engine.js';
import { DIFFICULTIES } from './cards.js';
import { pick } from './rng.js';

/** Deep-clone a match for simulation (the rng function is stubbed out). */
export function cloneState(state) {
  const { rng, ...rest } = state;
  const copy = JSON.parse(JSON.stringify(rest));
  copy.rng = () => 0.5;
  copy.fx = [];
  return copy;
}

/** Every play the Warden could make right now, as {uid, opts, label}. */
export function legalPlays(state, side) {
  const plays = [];
  const foeSide = other(side);
  for (const inst of state[side].hand) {
    if (!canAfford(state, side, inst)) continue;
    const def = defOf(inst);
    if (def.type === 'creature') {
      for (const lane of emptyLanes(state, side)) {
        plays.push({ uid: inst.uid, opts: { lane }, label: `play ${def.name} to lane ${lane}` });
      }
    } else if (def.effect && def.effect.target === 'any') {
      for (const { lane } of creaturesOf(state, foeSide)) {
        plays.push({ uid: inst.uid, opts: { target: { type: 'creature', side: foeSide, lane } }, label: `${def.name} at a creature` });
      }
      plays.push({ uid: inst.uid, opts: { target: { type: 'face', side: foeSide } }, label: `${def.name} at the hero` });
    } else if (def.effect && def.effect.target === 'enemyCreature') {
      for (const { lane } of creaturesOf(state, foeSide)) {
        plays.push({ uid: inst.uid, opts: { target: { type: 'creature', side: foeSide, lane } }, label: `${def.name} at a creature` });
      }
    } else {
      plays.push({ uid: inst.uid, opts: {}, label: `cast ${def.name}` });
    }
  }
  return plays;
}

/** Human heuristics layered over the raw evaluation. */
function playHeuristic(state, side, play, def) {
  const foeSide = other(side);
  let bonus = 0;
  const eff = def.effect;
  if (def.type === 'creature') {
    const opposite = state[foeSide].board[play.opts.lane];
    if (!opposite) bonus += 0.7;                       // an open lane threatens face
    else if (opposite.keywords.includes('guard')) bonus -= 0.4;
    if (def.keywords.includes('guard') && state[side].life <= 10) bonus += 1.6;
    if (def.keywords.includes('swift') && state[foeSide].life <= def.atk + 2) bonus += 2.5;
  }
  if (eff) {
    if (eff.kind === 'energy') bonus += 2.2;           // tempo the evaluator cannot see
    if (eff.kind === 'damageAll' || eff.kind === 'burnAll') {
      const targets = creaturesOf(state, foeSide).length;
      if (targets < 2) bonus -= 3.2;                   // hold the board-clear
      if (targets >= 3) bonus += 1.4;
    }
    if (eff.kind === 'heal' && state[side].life > state[side].maxLife - 3) bonus -= 4;
    if (eff.kind === 'buffAll' && creaturesOf(state, side).length === 0) bonus -= 6;
    if (eff.kind === 'draw' && state[side].hand.length >= 7) bonus -= 2;
    if (eff.kind === 'damage' && play.opts.target && play.opts.target.type === 'face') {
      if (state[foeSide].life <= eff.amount) bonus += 30;      // lethal
      else if (state[foeSide].life > 12) bonus -= 1.8;         // save burn for creatures
    }
  }
  return bonus;
}

function attackHeuristic(state, side, lane, target) {
  const foeSide = other(side);
  const attacker = state[side].board[lane];
  let bonus = 0;
  if (target.type === 'face') {
    if (state[foeSide].life + state[foeSide].armor <= attacker.atk) bonus += 40; // lethal
    if (state[side].life < state[foeSide].life - 6) bonus -= 1.2;               // losing the race: trade
  } else {
    const defender = state[foeSide].board[target.lane];
    const kills = attacker.atk >= defender.hp || attacker.keywords.includes('venom');
    const survives = defender.atk < attacker.hp && !defender.keywords.includes('venom');
    if (kills && survives) bonus += 2.4;                 // a clean, free trade
    if (kills && defender.atk >= 4) bonus += 1.6;        // remove the big threat
    if (!kills && !survives) bonus -= 2.0;               // dying for nothing
    if (defender.keywords.includes('guard')) bonus += 0.5;
  }
  return bonus;
}

/**
 * The Warden’s next single action: {type:'play'|'attack'|'end', ...}.
 * The controller executes one, animates, then asks again — so the Warden
 * visibly thinks step by step and reacts to its own plays.
 */
export function nextWardenAction(state) {
  const side = 'foe';
  if (state.over || state.active !== side) return { type: 'end' };
  const mistakes = (DIFFICULTIES[state.difficulty] || DIFFICULTIES.adept).mistakes;
  const base = evaluate(state, side);
  const candidates = [];

  for (const play of legalPlays(state, side)) {
    const inst = state[side].hand.find((c) => c.uid === play.uid);
    const def = defOf(inst);
    const sim = cloneState(state);
    if (!playCard(sim, side, play.uid, play.opts)) continue;
    let score = evaluate(sim, side) - base + playHeuristic(state, side, play, def);
    if (sim.winner === side) score += 100;
    score -= def.cost * 0.12;                            // slight thrift
    candidates.push({ type: 'play', uid: play.uid, opts: play.opts, score, label: play.label });
  }
  for (const { lane } of readyAttackers(state, side)) {
    for (const target of legalAttackTargets(state, side)) {
      const sim = cloneState(state);
      if (!attack(sim, side, lane, target)) continue;
      let score = evaluate(sim, side) - base + attackHeuristic(state, side, lane, target);
      if (sim.winner === side) score += 100;
      candidates.push({ type: 'attack', lane, target, score, label: `attack from lane ${lane}` });
    }
  }

  // Cold Gaze: spend leftover energy picking off a creature or closing the race.
  if (!state.foe.powerUsed && state.foe.energy >= 2) {
    const targets = [...creaturesOf(state, 'hero').map(({ lane }) => ({ type: 'creature', side: 'hero', lane })),
      { type: 'face', side: 'hero' }];
    for (const target of targets) {
      const sim = cloneState(state);
      if (!useWardenPower(sim, target)) continue;
      let score = evaluate(sim, side) - base - 0.9; // prefer real cards first
      if (sim.winner === side) score += 100;
      candidates.push({ type: 'power', target, score, label: 'Cold Gaze' });
    }
  }

  const worthwhile = candidates.filter((c) => c.score > 0.05);
  if (!worthwhile.length) return { type: 'end' };
  worthwhile.sort((a, b) => b.score - a.score);
  if (state.rng() < mistakes) {
    // A weaker Warden sometimes takes a merely-decent line, or stops early.
    if (state.rng() < 0.25) return { type: 'end' };
    return pick(state.rng, worthwhile.slice(0, Math.min(4, worthwhile.length)));
  }
  return worthwhile[0];
}
