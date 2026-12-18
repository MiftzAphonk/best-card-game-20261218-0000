// shots.js — staged mid-duel states for screenshots (?shot=table|victory|defeat).
// Real engine state, arranged at a dramatic moment: full lanes, a Kindled
// phoenix, poison ticking, the Flourish meter one card from drawing.

import { createMatch, makeInstance, log } from './engine.js';

function creature(defId, atk, hp, tweak = {}) {
  const inst = makeInstance(defId);
  if (atk !== undefined) inst.atk = atk;
  if (hp !== undefined) { inst.hp = hp; inst.maxHp = Math.max(inst.maxHp, hp); }
  Object.assign(inst, tweak);
  return inst;
}

export function stagedMatch(kind) {
  const state = createMatch({ seed: 7, difficulty: 'adept', relicId: 'ember-heart', draftedIds: ['falling-star', 'wild-growth', 'void-lance'] });
  state.turn = 6;
  state.active = 'hero';
  state.hero.life = 17; state.hero.armor = 3;
  state.hero.energy = 5; state.hero.maxEnergy = 6;
  state.hero.cardsThisTurn = 2;
  state.foe.life = 14; state.foe.armor = 0;
  state.foe.energy = 2; state.foe.maxEnergy = 6;
  state.hero.board = [
    creature('ember-phoenix', 6, 5),                                   // Kindled +1/+1
    creature('grove-keeper', 2, 4),                                    // Guard, wounded
    creature('mist-serpent', 3, 3, { poison: 1 }),
  ];
  state.foe.board = [
    creature('hollow-knight', 3, 4),                                   // Ward up
    creature('briar-boar', 2, 2, { poison: 2 }),
    creature('star-eater-whelp', 5, 3, { frozen: true }),
  ];
  state.hero.hand = ['falling-star', 'tide-oracle', 'wild-growth', 'void-lance', 'cinder-imp'].map(makeInstance);
  state.foe.hand = ['eclipse', 'ash-hound', 'second-wind', 'umbral-reaper'].map(makeInstance);
  state.hero.deck = state.hero.deck.slice(0, 11);
  state.foe.deck = state.foe.deck.slice(0, 12);
  state.hero.stats = { played: 11, slain: 5, damage: 16, biggest: 6, healed: 5 };
  state.foe.stats = { played: 10, slain: 4, damage: 13, biggest: 5, healed: 2 };
  state.log = [];
  log(state, '— Your turn 6 —', 'big');
  log(state, 'You play <b>🦅 Ember Phoenix</b> — <b>Kindled!</b>', 'good');
  log(state, '☠️ Poison bites <b>Briar Boar</b> for 2.');
  log(state, '❄️ <b>Star-Eater Whelp</b> is frozen solid.');
  log(state, '✨ One more card triggers <b>Flourish</b> — draw!', 'big');
  state.fx = [];
  if (kind === 'victory') {
    state.foe.life = 0; state.winner = 'hero'; state.over = true;
    state.hero.life = 11;
  }
  if (kind === 'defeat') {
    state.hero.life = 0; state.hero.armor = 0; state.winner = 'foe'; state.over = true;
    state.foe.life = 6;
  }
  return state;
}
