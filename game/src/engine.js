// engine.js — the rules of Emberfall Duel, free of any DOM so it can be
// playtested headlessly. State in, state mutated, events out via state.fx / state.log.
//
// The duel: three lanes, one creature per lane per side. Energy refills and
// grows each turn. Kindling: a card played beside its own faction gains power.
// Flourish: every 3rd card played in a turn draws a card. Guard must be
// attacked first; spells may slip past. First hero to 0 life falls.

import { CARD_BY_ID, RELIC_BY_ID, DIFFICULTIES, coreDeckIds, effectiveCost } from './cards.js';
import { makeRng, shuffle } from './rng.js';

export const LANES = ['Sky', 'Stone', 'Grove'];
export const MAX_ENERGY = 8;
export const HAND_LIMIT = 8;

let nextUid = 1;
export function makeInstance(defId) {
  const def = CARD_BY_ID[defId];
  return {
    uid: nextUid++, defId, atk: def.atk, hp: def.hp, maxHp: def.hp,
    keywords: [...def.keywords], sick: false, spent: false,
    poison: 0, frozen: false, wardUp: def.keywords.includes('ward'),
  };
}
export const defOf = (inst) => CARD_BY_ID[inst.defId];
export const other = (side) => (side === 'hero' ? 'foe' : 'hero');

function makeSide(name, life) {
  return {
    name, life, maxLife: life, armor: 0,
    energy: 0, maxEnergy: 1, deck: [], hand: [], board: [null, null, null],
    discard: [], fatigue: 0, powerUsed: false, cardsThisTurn: 0,
    stats: { played: 0, slain: 0, damage: 0, biggest: 0, healed: 0 },
  };
}

/** Build a fresh match. draftedIds: the 3 cards the player picked in the draft. */
export function createMatch({ seed = 1, difficulty = 'adept', relicId = 'ember-heart', draftedIds = [] } = {}) {
  const rng = makeRng(seed);
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.adept;
  const relic = RELIC_BY_ID[relicId] || RELIC_BY_ID['ember-heart'];
  const hero = makeSide('You, the Kindler', 24 + (relic.lifeBonus || 0));
  const foe = makeSide(diff.name, diff.life);
  hero.deck = shuffle(rng, [...coreDeckIds('balanced'), ...draftedIds].map(makeInstance));
  foe.deck = shuffle(rng, [...coreDeckIds(diff.deckBias), 'magma-titan', 'eclipse', 'star-eater-whelp'].map(makeInstance));
  const state = {
    rng, seed, difficulty, relic, hero, foe,
    turn: 0, active: 'hero', winner: null, over: false,
    log: [], fx: [], lastPlay: null,
  };
  drawCards(state, 'hero', 5 + (relic.extraCard || 0), true);
  drawCards(state, 'foe', 6, true); // the Warden goes second, so it holds one more card
  log(state, `The duel begins. Relic: <b>${relic.name}</b>.`, 'big');
  startTurn(state, 'hero');
  return state;
}

export function log(state, html, cls = '') {
  state.log.push({ html, cls });
  if (state.log.length > 80) state.log.shift();
}
function fx(state, kind, side, lane, text) {
  state.fx.push({ kind, side, lane, text });
}

/** Draw n cards; an empty deck bites back with growing fatigue. */
export function drawCards(state, side, n, silent = false) {
  const p = state[side];
  for (let i = 0; i < n; i++) {
    if (p.deck.length === 0) {
      p.fatigue += 1;
      damageHero(state, side, p.fatigue, 'fatigue');
      log(state, `${p.name}’s deck is empty — <b>fatigue ${p.fatigue}</b>!`, 'bad');
      continue;
    }
    const card = p.deck.pop();
    if (p.hand.length >= HAND_LIMIT) {
      p.discard.push(card);
      log(state, `${p.name}’s hand is full; a card burns away.`, 'bad');
    } else {
      p.hand.push(card);
      if (!silent) fx(state, 'draw', side, -1, '');
    }
  }
}

/** Begin a side’s turn: energy grows, poison ticks, creatures wake. */
export function startTurn(state, side) {
  if (state.over) return;
  state.active = side;
  if (side === 'hero') state.turn += 1;
  const p = state[side];
  p.maxEnergy = Math.min(MAX_ENERGY, p.maxEnergy + 1);
  p.energy = p.maxEnergy;
  if (side === 'hero' && state.turn === 1 && state.relic.firstEnergy) {
    p.energy += state.relic.firstEnergy;
  }
  p.powerUsed = false;
  p.cardsThisTurn = 0;
  for (const c of p.board) {
    if (!c) continue;
    if (c.poison > 0) {
      log(state, `☠️ Poison bites <b>${defOf(c).name}</b> for ${c.poison}.`);
      damageCreature(state, side, p.board.indexOf(c), c.poison, {});
      c.poison = Math.max(0, c.poison - 1);
    }
  }
  for (const c of p.board) {
    if (!c) continue;
    c.sick = false;
    if (c.frozen) { c.frozen = false; c.spent = true; log(state, `❄️ <b>${defOf(c).name}</b> is frozen solid.`); }
    else c.spent = false;
  }
  if (state.turn > 1 || side === 'foe') drawCards(state, side, 1);
  log(state, side === 'hero' ? `— Your turn ${state.turn} —` : `— The Warden broods —`, 'big');
  checkWinner(state);
}

/** End the active side’s turn and hand over. */
export function endTurn(state) {
  if (state.over) return;
  const next = other(state.active);
  startTurn(state, next);
}

export function costOf(state, side, inst) {
  return effectiveCost(defOf(inst), side === 'hero' ? state.relic : null);
}
export function canAfford(state, side, inst) {
  return state[side].energy >= costOf(state, side, inst);
}
export function emptyLanes(state, side) {
  return state[side].board.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
}
export function creaturesOf(state, side) {
  return state[side].board.map((c, lane) => ({ c, lane })).filter((x) => x.c);
}
export function hasGuard(state, side) {
  return state[side].board.some((c) => c && c.keywords.includes('guard'));
}
/** Is this faction already standing on the side’s board? (Kindling check.) */
export function factionOnBoard(state, side, faction, exceptUid = -1) {
  return state[side].board.some((c) => c && c.uid !== exceptUid && defOf(c).faction === faction);
}

/**
 * Play a card from hand. opts: { lane } for creatures,
 * { target: {type:'creature', side, lane} | {type:'face', side} } for aimed spells.
 * Returns true when the play was legal and resolved.
 */
export function playCard(state, side, uid, opts = {}) {
  if (state.over || state.active !== side) return false;
  const p = state[side];
  const idx = p.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return false;
  const inst = p.hand[idx];
  const def = defOf(inst);
  const cost = costOf(state, side, inst);
  if (p.energy < cost) return false;
  if (def.type === 'creature') {
    if (opts.lane === undefined || p.board[opts.lane]) return false;
  }
  if (def.effect && def.effect.target && !opts.target) return false;

  p.energy -= cost;
  p.hand.splice(idx, 1);
  p.stats.played += 1;
  p.cardsThisTurn += 1;
  const kindled = factionOnBoard(state, side, def.faction, uid);
  log(state, `${side === 'hero' ? 'You play' : 'Warden plays'} <b>${def.icon} ${def.name}</b>${kindled ? ' — <b>Kindled!</b>' : ''}.`,
    side === 'hero' ? 'good' : 'bad');
  state.lastPlay = { side, uid, defId: def.id };

  if (def.type === 'creature') {
    inst.sick = !def.keywords.includes('swift');
    inst.spent = inst.sick;
    if (side === 'hero' && state.relic.creatureHpBonus) {
      inst.hp += state.relic.creatureHpBonus; inst.maxHp += state.relic.creatureHpBonus;
    }
    if (kindled) { inst.atk += 1; inst.hp += 1; inst.maxHp += 1; }
    p.board[opts.lane] = inst;
    fx(state, 'play', side, opts.lane, kindled ? 'KINDLED +1/+1' : '');
    if (def.effect) resolveEffect(state, side, def.effect, { source: inst, kindled });
  } else {
    p.discard.push(inst);
    fx(state, 'spell', side, -1, `${def.icon} ${def.name}`);
    if (def.effect) resolveEffect(state, side, def.effect, { target: opts.target, kindled });
  }
  if (p.cardsThisTurn % 3 === 0) {
    log(state, `✨ <b>Flourish!</b> ${side === 'hero' ? 'You draw' : 'The Warden draws'} a card.`, 'big');
    fx(state, 'info', side, -1, 'FLOURISH — draw!');
    drawCards(state, side, 1);
  }
  checkWinner(state);
  return true;
}

/** Resolve a card or hero-power effect. Amounts grow by 1 when Kindled. */
export function resolveEffect(state, side, effect, ctx = {}) {
  const foeSide = other(side);
  const bonus = ctx.kindled ? 1 : 0;
  const burnBonus = side === 'hero' ? (state.relic.burnBonus || 0) : 0;
  const amt = effect.amount + bonus;
  switch (effect.kind) {
    case 'draw': drawCards(state, side, amt); break;
    case 'heal': healHero(state, side, amt); break;
    case 'armor':
      state[side].armor += amt;
      fx(state, 'buff', side, -1, `+${amt} Armor`);
      log(state, `${state[side].name} gains <b>${amt} Armor</b>.`);
      break;
    case 'mend':
      healHero(state, side, amt);
      state[side].armor += 2;
      fx(state, 'buff', side, -1, '+2 Armor');
      break;
    case 'energy':
      state[side].energy += amt;
      fx(state, 'info', side, -1, `+${amt} energy`);
      log(state, `${state[side].name} steals a moment: <b>+${amt} energy</b>.`);
      break;
    case 'burnFace':
      damageHero(state, foeSide, amt + burnBonus, 'burn', side);
      break;
    case 'burnAll':
    case 'damageAll':
      for (const { lane } of creaturesOf(state, foeSide)) {
        damageCreature(state, foeSide, lane, amt + burnBonus, { sourceSide: side });
      }
      break;
    case 'damage':
      if (ctx.target && ctx.target.type === 'face') damageHero(state, ctx.target.side, amt + burnBonus, 'spell', side);
      else if (ctx.target) damageCreature(state, ctx.target.side, ctx.target.lane, amt + burnBonus, { sourceSide: side });
      break;
    case 'damageFreeze':
      if (ctx.target) {
        const c = state[ctx.target.side].board[ctx.target.lane];
        damageCreature(state, ctx.target.side, ctx.target.lane, amt + burnBonus, { sourceSide: side });
        if (c && c.hp > 0) { c.frozen = true; fx(state, 'info', ctx.target.side, ctx.target.lane, '❄ FROZEN'); }
      }
      break;
    case 'freezeStrongest': {
      const foes = creaturesOf(state, foeSide);
      if (foes.length) {
        const best = foes.sort((a, b) => b.c.atk - a.c.atk)[0];
        best.c.frozen = true;
        fx(state, 'info', foeSide, best.lane, '❄ FROZEN');
        log(state, `❄️ <b>${defOf(best.c).name}</b> is frozen.`);
      }
      break;
    }
    case 'poison':
      if (ctx.target) {
        const c = state[ctx.target.side].board[ctx.target.lane];
        if (c) { c.poison += amt; fx(state, 'info', ctx.target.side, ctx.target.lane, `☠ POISON ${c.poison}`); }
      }
      break;
    case 'poisonAll':
      for (const { c, lane } of creaturesOf(state, foeSide)) {
        c.poison += amt;
        fx(state, 'info', foeSide, lane, `☠ POISON ${c.poison}`);
      }
      break;
    case 'buffAll':
      for (const { c, lane } of creaturesOf(state, side)) {
        if (ctx.source && c.uid === ctx.source.uid) continue;
        c.atk += amt; c.hp += amt; c.maxHp += amt;
        fx(state, 'buff', side, lane, `+${amt}/+${amt}`);
      }
      break;
    default: break;
  }
  checkWinner(state);
}

/** Wound a creature. Ward swallows the first wound whole; venom always kills. */
export function damageCreature(state, side, lane, amount, { venom = false, sourceSide = null } = {}) {
  const p = state[side];
  const c = p.board[lane];
  if (!c || amount <= 0) return 0;
  if (c.wardUp) {
    c.wardUp = false;
    fx(state, 'info', side, lane, '✦ WARD');
    log(state, `✦ <b>${defOf(c).name}</b>’s ward swallows the blow.`);
    return 0;
  }
  c.hp -= amount;
  fx(state, 'damage', side, lane, `-${amount}`);
  if (venom && c.hp > 0) {
    c.hp = 0;
    fx(state, 'damage', side, lane, '☠ VENOM');
  }
  if (c.hp <= 0) {
    p.board[lane] = null;
    p.discard.push(c);
    if (sourceSide && sourceSide !== side) state[sourceSide].stats.slain += 1;
    fx(state, 'death', side, lane, '💥');
    log(state, `💥 <b>${defOf(c).name}</b> falls.`);
  }
  return amount;
}

/** Wound a hero; Armor soaks damage before life does. */
export function damageHero(state, side, amount, why = 'attack', sourceSide = null) {
  const p = state[side];
  if (amount <= 0 || state.over) return 0;
  const soaked = Math.min(p.armor, amount);
  p.armor -= soaked;
  const through = amount - soaked;
  p.life -= through;
  if (sourceSide) {
    const s = state[sourceSide].stats;
    s.damage += amount;
    s.biggest = Math.max(s.biggest, amount);
  }
  fx(state, 'damage', side, -1, soaked && !through ? `🛡 -${soaked}` : `-${amount}`);
  if (why !== 'fatigue') {
    log(state, `${p.name} takes <b>${amount}</b>${soaked ? ` (${soaked} soaked by Armor)` : ''}. Life: <b>${Math.max(0, p.life)}</b>.`,
      side === 'hero' ? 'bad' : 'good');
  }
  checkWinner(state);
  return amount;
}

export function healHero(state, side, amount) {
  const p = state[side];
  const healed = Math.min(amount, p.maxLife - p.life);
  p.life += healed;
  p.stats.healed += healed;
  fx(state, 'heal', side, -1, `+${healed} life`);
  if (healed > 0) log(state, `💚 ${p.name} restores <b>${healed}</b> life.`);
  return healed;
}

/** Legal attack targets for a ready creature: Guards first, else anything. */
export function legalAttackTargets(state, side) {
  const foeSide = other(side);
  const guards = creaturesOf(state, foeSide).filter(({ c }) => c.keywords.includes('guard'));
  if (guards.length) return guards.map(({ lane }) => ({ type: 'creature', side: foeSide, lane }));
  return [
    ...creaturesOf(state, foeSide).map(({ lane }) => ({ type: 'creature', side: foeSide, lane })),
    { type: 'face', side: foeSide },
  ];
}
export function readyAttackers(state, side) {
  return creaturesOf(state, side).filter(({ c }) => !c.spent && !c.sick && c.atk > 0);
}

/** One creature attacks a creature (they wound each other) or the enemy hero. */
export function attack(state, side, lane, target) {
  if (state.over || state.active !== side) return false;
  const p = state[side];
  const c = p.board[lane];
  if (!c || c.spent || c.sick || c.atk <= 0) return false;
  const legal = legalAttackTargets(state, side);
  const ok = legal.some((t) => t.type === target.type && t.lane === target.lane);
  if (!ok) return false;
  c.spent = true;
  const foeSide = other(side);
  fx(state, 'attack', side, lane, '');
  if (target.type === 'face') {
    log(state, `${defOf(c).icon} <b>${defOf(c).name}</b> strikes ${state[foeSide].name} for <b>${c.atk}</b>!`,
      side === 'hero' ? 'good' : 'bad');
    damageHero(state, foeSide, c.atk, 'attack', side);
  } else {
    const defender = state[foeSide].board[target.lane];
    if (!defender) return false;
    log(state, `${defOf(c).icon} <b>${defOf(c).name}</b> (${c.atk}/${c.hp}) clashes with <b>${defOf(defender).name}</b> (${defender.atk}/${defender.hp}).`);
    const defAtk = defender.atk;
    const defVenom = defender.keywords.includes('venom');
    damageCreature(state, foeSide, target.lane, c.atk,
      { venom: c.keywords.includes('venom'), sourceSide: side });
    if (p.board[lane] === c) {
      damageCreature(state, side, lane, defAtk, { venom: defVenom, sourceSide: foeSide });
    }
  }
  checkWinner(state);
  return true;
}

/** The hero’s relic power, once per turn. Only the player carries a relic. */
export function useHeroPower(state, target) {
  if (state.over || state.active !== 'hero') return false;
  const p = state.hero;
  const power = state.relic;
  if (p.powerUsed || p.energy < power.powerCost) return false;
  if (power.power.target && !target) return false;
  p.energy -= power.powerCost;
  p.powerUsed = true;
  log(state, `You invoke <b>${power.powerName}</b>.`, 'good');
  fx(state, 'spell', 'hero', -1, `${power.icon} ${power.powerName}`);
  resolveEffect(state, 'hero', power.power, { target });
  checkWinner(state);
  return true;
}

/** The Warden’s own power: Cold Gaze, once per turn for 2 energy. */
export function useWardenPower(state, target) {
  if (state.over || state.active !== 'foe') return false;
  const p = state.foe;
  if (p.powerUsed || p.energy < 2 || !target) return false;
  const amount = (DIFFICULTIES[state.difficulty] || DIFFICULTIES.adept).powerDamage || 1;
  p.energy -= 2;
  p.powerUsed = true;
  log(state, `🦉 The Warden’s <b>Cold Gaze</b> falls for ${amount}.`, 'bad');
  fx(state, 'spell', 'foe', -1, '🦉 Cold Gaze');
  if (target.type === 'face') damageHero(state, 'hero', amount, 'spell', 'foe');
  else damageCreature(state, 'hero', target.lane, amount, { sourceSide: 'foe' });
  checkWinner(state);
  return true;
}

export function checkWinner(state) {
  if (state.over) return state.winner;
  if (state.foe.life <= 0 && state.hero.life <= 0) state.winner = 'draw';
  else if (state.foe.life <= 0) state.winner = 'hero';
  else if (state.hero.life <= 0) state.winner = 'foe';
  if (state.winner) {
    state.over = true;
    log(state, state.winner === 'hero' ? '🏆 The Warden falls!' : '🌑 Darkness takes the table.', 'big');
  }
  return state.winner;
}

/** A rough board-and-life score from one side’s view; the AI thinks with it. */
export function evaluate(state, side) {
  const me = state[side];
  const foe = state[other(side)];
  const boardValue = (p) => p.board.reduce((sum, c) => {
    if (!c) return sum;
    let v = c.atk * 1.75 + c.hp * 1.15;
    if (c.keywords.includes('guard')) v += 2.2;
    if (c.keywords.includes('venom')) v += 2.4;
    if (c.wardUp) v += 1.8;
    if (c.keywords.includes('swift')) v += 0.8;
    v -= c.poison * 1.2;
    if (c.frozen) v -= 1.5;
    return sum + v;
  }, 0);
  return (me.life - foe.life) * 1.25 + (me.armor - foe.armor) * 0.7
    + boardValue(me) - boardValue(foe)
    + (me.hand.length - foe.hand.length) * 0.9;
}
