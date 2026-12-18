// main.js — controller: title & draft screens, click/keyboard play, the
// Warden’s animated turn, help and ending overlays, screenshot staging.

import { RELICS, DIFFICULTIES, CARD_BY_ID, draftPoolIds } from './cards.js';
import {
  createMatch, playCard, attack, endTurn, useHeroPower, useWardenPower, defOf, canAfford,
  emptyLanes, creaturesOf, legalAttackTargets, costOf,
} from './engine.js';
import { nextWardenAction } from './ai.js';
import { renderTable, playFx, cardHtml, tooltipHtml, startEmberField } from './render.js';
import { sfx, startMusic, setSound, setMusic, audioState } from './audio.js';
import { makeRng, sample, seedFromUrl } from './rng.js';
import { stagedMatch } from './shots.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let state = null;
let difficulty = 'adept';
let relicId = 'ember-heart';
let draftPicks = [];
let overlayMode = null; // 'title' | 'draft' | 'help' | 'end' | null
let helpReturn = null;
const ui = { selectedUid: null, selectedLane: null, powerArmed: false, busy: false, message: '' };

function clearSelection() {
  ui.selectedUid = null; ui.selectedLane = null; ui.powerArmed = false; ui.message = '';
}

/** Which lanes/targets glow for the current selection. */
function selectionHints() {
  const hints = { openLanes: new Set(), targets: new Set() };
  if (!state || state.over || state.active !== 'hero' || ui.busy) return hints;
  if (ui.powerArmed) {
    addEffectTargets(hints, state.relic.power);
    return hints;
  }
  if (ui.selectedLane !== null) {
    for (const t of legalAttackTargets(state, 'hero')) {
      hints.targets.add(t.type === 'face' ? 'foe:face' : `foe:${t.lane}`);
    }
    return hints;
  }
  const inst = state.hero.hand.find((c) => c.uid === ui.selectedUid);
  if (!inst) return hints;
  const def = defOf(inst);
  if (def.type === 'creature') {
    for (const lane of emptyLanes(state, 'hero')) hints.openLanes.add(lane);
  } else if (def.effect && def.effect.target) {
    addEffectTargets(hints, def.effect);
  }
  return hints;
}
function addEffectTargets(hints, effect) {
  if (!effect || !effect.target) return;
  for (const { lane } of creaturesOf(state, 'foe')) hints.targets.add(`foe:${lane}`);
  if (effect.target === 'any') hints.targets.add('foe:face');
}

function refresh() {
  if (!state) return;
  const hints = selectionHints();
  const sounds = new Set(state.fx.map((e) => e.kind));
  renderTable(state, { ...ui, ...hints });
  playFx(state);
  if (sounds.has('death')) sfx.death();
  else if (sounds.has('attack')) sfx.attack();
  else if (sounds.has('damage')) sfx.hurt();
  if (sounds.has('heal')) sfx.heal();
  if (sounds.has('spell')) sfx.spell();
  if (sounds.has('play')) sfx.play();
  if (sounds.has('draw')) sfx.draw();
}

async function afterAction() {
  refresh();
  if (state.over) {
    await sleep(950);
    showEnd();
  }
}

/* ---------------- player actions ---------------- */

function selectHandCard(uid) {
  if (ui.busy || !state || state.active !== 'hero' || state.over) return;
  const inst = state.hero.hand.find((c) => c.uid === uid);
  if (!inst) return;
  const def = defOf(inst);
  if (!canAfford(state, 'hero', inst)) {
    ui.message = `Not enough energy for ${def.name} (needs ${costOf(state, 'hero', inst)}⚡).`;
    sfx.error(); refresh(); return;
  }
  if (ui.selectedUid === uid && def.type === 'spell' && !(def.effect && def.effect.target)) {
    clearSelection();
    if (playCard(state, 'hero', uid, {})) { sfx.spell(); afterAction(); }
    return;
  }
  clearSelection();
  ui.selectedUid = uid;
  sfx.select();
  if (def.type === 'creature') {
    ui.message = emptyLanes(state, 'hero').length
      ? `Choose a lane for ${def.name}. Same-faction neighbours Kindle it (+1/+1).`
      : 'All three lanes are full.';
  } else if (def.effect && def.effect.target) {
    ui.message = creaturesOf(state, 'foe').length || def.effect.target === 'any'
      ? `Choose a target for ${def.name}.` : `${def.name} has no target.`;
  } else {
    ui.message = `Click ${def.name} again to cast it.`;
  }
  refresh();
}

async function playSelectedToLane(lane) {
  const uid = ui.selectedUid;
  if (uid === null) return;
  clearSelection();
  if (playCard(state, 'hero', uid, { lane })) {
    if (state.log[state.log.length - 1]?.html.includes('Kindled')) sfx.kindle();
    await afterAction();
  } else { sfx.error(); refresh(); }
}

async function aimAt(target) {
  if (ui.powerArmed) {
    clearSelection();
    if (useHeroPower(state, target)) await afterAction();
    else { sfx.error(); refresh(); }
    return;
  }
  if (ui.selectedLane !== null) {
    const lane = ui.selectedLane;
    clearSelection();
    if (attack(state, 'hero', lane, target)) await afterAction();
    else { sfx.error(); refresh(); }
    return;
  }
  if (ui.selectedUid !== null) {
    const uid = ui.selectedUid;
    clearSelection();
    if (playCard(state, 'hero', uid, { target })) await afterAction();
    else { sfx.error(); refresh(); }
  }
}

function selectAttacker(lane) {
  if (ui.busy || !state || state.active !== 'hero' || state.over) return;
  const c = state.hero.board[lane];
  if (!c) return;
  if (c.spent || c.sick) {
    ui.message = c.sick ? `${defOf(c).name} just arrived — it attacks next turn (Swift aside).`
      : `${defOf(c).name} has already acted this turn.`;
    sfx.error(); refresh(); return;
  }
  const was = ui.selectedLane;
  clearSelection();
  if (was !== lane) {
    ui.selectedLane = lane;
    ui.message = `${defOf(c).name} ready — choose a target${state.foe.board.some((x) => x && x.keywords.includes('guard')) ? ' (Guard first!)' : ''}.`;
    sfx.select();
  }
  refresh();
}

/* ---------------- the Warden’s turn ---------------- */

async function runWardenTurn() {
  ui.busy = true;
  clearSelection();
  refresh();
  await sleep(650);
  for (let step = 0; step < 40 && !state.over; step++) {
    const action = nextWardenAction(state);
    if (action.type === 'end') break;
    if (action.type === 'play') playCard(state, 'foe', action.uid, action.opts);
    else if (action.type === 'attack') attack(state, 'foe', action.lane, action.target);
    else if (action.type === 'power') useWardenPower(state, action.target);
    refresh();
    await sleep(720);
  }
  ui.busy = false;
  if (!state.over) {
    endTurn(state); // hands back to the hero
    sfx.turn();
    ui.message = 'Your move. Kindle a faction, mind the Guard.';
  }
  await afterAction();
}

async function onEndTurn() {
  if (ui.busy || !state || state.active !== 'hero' || state.over) return;
  clearSelection();
  endTurn(state); // now the Warden
  sfx.turn();
  refresh();
  await runWardenTurn();
}

/* ---------------- overlays ---------------- */

function showOverlay(html, mode) {
  overlayMode = mode;
  const overlay = $('overlay');
  overlay.innerHTML = html;
  overlay.classList.add('show');
}
function hideOverlay() {
  overlayMode = null;
  $('overlay').classList.remove('show');
  $('overlay').innerHTML = '';
}

function showTitle() {
  const relicPicks = RELICS.map((r) => `
    <button class="pick ${r.id === relicId ? 'chosen' : ''}" data-relic="${r.id}">
      <span class="pick-icon">${r.icon}</span><b>${r.name}</b>
      <span>${r.text}</span><span>Power: ${r.powerName} (${r.powerCost}⚡) — ${r.powerText}</span>
    </button>`).join('');
  const diffPicks = Object.entries(DIFFICULTIES).map(([id, d]) => `
    <button class="diff ${id === difficulty ? 'chosen' : ''}" data-diff="${id}">
      ${d.name.replace(' Warden', '')}<small>${d.blurb}</small>
    </button>`).join('');
  showOverlay(`<div class="panel">
    <div class="title-suits"><span class="s-ember">🔥</span><span class="s-tide">🌊</span><span class="s-thorn">🌿</span><span class="s-void">✦</span></div>
    <h1 class="game-title">Emberfall Duel</h1>
    <p class="game-subtitle">Draft three cards. Kindle four factions across three lanes. Fell the Warden.</p>
    <p class="lede">A card battler of <b>Guard</b>, <b>Venom</b>, <b>Wards</b> and frozen lanes — every card you play
      beside its own faction is <b>Kindled</b> (+1/+1), and every 3rd card in a turn draws another.
      The Warden reads your board and trades ruthlessly. Bring it to 0 life before it does the same to you.</p>
    <div class="pick-label">Choose your relic</div>
    <div class="pick-row">${relicPicks}</div>
    <div class="pick-label">Choose your Warden</div>
    <div class="diff-row">${diffPicks}</div>
    <div>
      <button class="big-btn" id="btn-start">⚔ Draft &amp; Duel</button>
      <button class="ghost-btn" id="btn-how">How to play</button>
    </div>
  </div>`, 'title');
  $('overlay').querySelectorAll('[data-relic]').forEach((el) =>
    el.addEventListener('click', () => { relicId = el.dataset.relic; sfx.select(); showTitle(); }));
  $('overlay').querySelectorAll('[data-diff]').forEach((el) =>
    el.addEventListener('click', () => { difficulty = el.dataset.diff; sfx.select(); showTitle(); }));
  $('btn-start').addEventListener('click', () => { startMusic(); sfx.kindle(); startDraft(); });
  $('btn-how').addEventListener('click', () => { helpReturn = 'title'; showHelp(); });
}

function startDraft() {
  draftPicks = [];
  showDraftRound();
}
function showDraftRound() {
  const rng = makeRng(seedFromUrl() + draftPicks.length * 7919 + Date.now() % 100000);
  const offer = sample(rng, draftPoolIds(), 3);
  const round = draftPicks.length + 1;
  const cards = offer.map((id) => {
    const inst = { uid: -1, defId: id, atk: CARD_BY_ID[id].atk, hp: CARD_BY_ID[id].hp,
      maxHp: CARD_BY_ID[id].hp, keywords: [...CARD_BY_ID[id].keywords], sick: false, spent: false,
      poison: 0, frozen: false, wardUp: false };
    return cardHtml(inst, { attrs: `data-draft="${id}"` });
  }).join('');
  showOverlay(`<div class="panel">
    <h2>Draft your fate — pick ${round} of 3</h2>
    <p class="lede">These three join your 21-card core deck. Chase a faction to Kindle,
      or take the answer your deck is missing.</p>
    <div class="draft-row">${cards}</div>
    <div class="draft-pips">${'●'.repeat(draftPicks.length)}${'○'.repeat(3 - draftPicks.length)}
      ${draftPicks.length ? ` · drafted: ${draftPicks.map((id) => CARD_BY_ID[id].name).join(', ')}` : ''}</div>
  </div>`, 'draft');
  $('overlay').querySelectorAll('[data-draft]').forEach((el) =>
    el.addEventListener('click', () => {
      draftPicks.push(el.dataset.draft);
      sfx.play();
      if (draftPicks.length < 3) showDraftRound();
      else beginMatch();
    }));
}

function beginMatch() {
  hideOverlay();
  state = createMatch({ seed: seedFromUrl(), difficulty, relicId, draftedIds: draftPicks });
  clearSelection();
  ui.busy = false;
  ui.message = 'Your move — click a card, then a lane. Keys 1–8 select, Space ends the turn.';
  sfx.turn();
  refresh();
}

function showHelp() {
  showOverlay(`<div class="panel">
    <h2>How to play Emberfall Duel</h2>
    <p class="lede">Reduce the Warden from its life total to <b>0</b> before it does the same to you.
      You each hold a hand, a deck, and <b>three lanes</b> — one creature per lane.</p>
    <div class="help-grid">
      <div><b>⚡ Energy.</b> Refills each turn and grows by 1 (to 8). Card costs are the blue orbs.</div>
      <div><b>🃏 Playing.</b> Click a card, then a glowing lane or target. Click an untargeted spell twice to cast.</div>
      <div><b>🔥 Kindling.</b> A card played while its faction already stands on your board is Kindled: creatures +1/+1, spells +1 effect.</div>
      <div><b>✨ Flourish.</b> Every 3rd card you play in one turn draws a card. Cheap cards chain!</div>
      <div><b>⚔ Attacking.</b> Click a glowing creature, then an enemy creature or the Warden’s portrait. They wound each other back.</div>
      <div><b>🛡 Guard.</b> Enemy Guards must be attacked before anything else. Spells slip past them.</div>
      <div><b>Keywords.</b> Swift attacks at once · Venom destroys what it wounds · Ward ignores the first wound · Frozen skips an attack · Poison ticks each turn.</div>
      <div><b>Relic power.</b> Once per turn, bottom-right. Armor soaks damage before life does.</div>
      <div><b>⌨ Keys.</b> <kbd>1</kbd>–<kbd>8</kbd> hand · <kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd> lanes · <kbd>Space</kbd> end turn · <kbd>Esc</kbd> cancel · <kbd>H</kbd> help · <kbd>M</kbd> mute.</div>
      <div><b>The Warden.</b> It simulates every play and attack, takes lethal, holds its board-clear, and makes clean trades. Bait its removal, then Kindle.</div>
    </div>
    <button class="big-btn" id="btn-close-help">Back to the duel</button>
  </div>`, 'help');
  $('btn-close-help').addEventListener('click', closeHelp);
}
function closeHelp() {
  if (helpReturn === 'title') { helpReturn = null; showTitle(); }
  else { hideOverlay(); refresh(); }
}

function showEnd() {
  const won = state.winner === 'hero';
  const draw = state.winner === 'draw';
  if (won) sfx.win(); else sfx.lose();
  const s = state.hero.stats;
  const boxes = [
    [state.turn, 'Turns'], [s.played, 'Cards played'], [s.slain, 'Creatures slain'],
    [s.damage, 'Damage dealt'], [s.biggest, 'Biggest hit'], [`${Math.max(0, state.hero.life)}❤`, 'Life left'],
  ].map(([num, cap]) => `<div class="stat-box"><div class="num">${num}</div><div class="cap">${cap}</div></div>`).join('');
  const confetti = won ? Array.from({ length: 60 }, (_, i) => {
    const colors = ['#ffd97a', '#ff7a33', '#3fb6d9', '#7fc24a', '#b07fe8'];
    return `<div class="confetti" style="left:${(i * 37) % 100}%;background:${colors[i % 5]};
      animation-duration:${2.4 + (i % 7) * 0.35}s;animation-delay:${(i % 11) * 0.14}s"></div>`;
  }).join('') : '';
  showOverlay(`${confetti}<div class="panel">
    <div style="font-size:44px">${won ? '🏆🔥🏆' : draw ? '🤝' : '🌑🦉🌑'}</div>
    <h2 class="end-title ${won ? 'win' : 'lose'}">${won ? 'Victory!' : draw ? 'A Draw' : 'Defeat'}</h2>
    <p class="end-flavour">${won
      ? 'The Warden’s lanes go cold. Emberfall is yours, Kindler.'
      : draw ? 'Both heroes fall together. The embers settle, undecided.'
      : 'The Warden keeps its cold lanes… this time. Kindle brighter.'}</p>
    <div class="stat-grid">${boxes}</div>
    <div>
      <button class="big-btn" id="btn-rematch">⚔ Rematch — draft anew</button>
      <button class="ghost-btn" id="btn-title">Title screen</button>
    </div>
  </div>`, 'end');
  $('btn-rematch').addEventListener('click', () => { startMusic(); startDraft(); });
  $('btn-title').addEventListener('click', () => showTitle());
}

/* ---------------- input wiring ---------------- */

function findInstance(el) {
  if (!state || !el) return null;
  if (el.dataset.hand) return state.hero.hand.find((c) => c.uid === Number(el.dataset.hand));
  if (el.dataset.board) {
    const [side, lane] = el.dataset.board.split(':');
    return state[side].board[Number(lane)];
  }
  return null;
}

document.addEventListener('click', (event) => {
  if (overlayMode) return;
  const handEl = event.target.closest('[data-hand]');
  if (handEl) { selectHandCard(Number(handEl.dataset.hand)); return; }
  const slotEl = event.target.closest('[data-slot]');
  if (slotEl) {
    const [side, lane] = slotEl.dataset.slot.split(':');
    if (side === 'hero' && ui.selectedUid !== null) playSelectedToLane(Number(lane));
    return;
  }
  const boardEl = event.target.closest('[data-board]');
  if (boardEl) {
    const [side, lane] = boardEl.dataset.board.split(':');
    const hints = selectionHints();
    if (hints.targets.has(`${side}:${lane}`)) aimAt({ type: 'creature', side, lane: Number(lane) });
    else if (side === 'hero') selectAttacker(Number(lane));
    return;
  }
  const faceEl = event.target.closest('[data-face]');
  if (faceEl) {
    const side = faceEl.dataset.face;
    if (selectionHints().targets.has(`${side}:face`)) aimAt({ type: 'face', side });
    return;
  }
  if (event.target.id === 'btn-end') onEndTurn();
});

$('btn-power').addEventListener('click', () => {
  if (ui.busy || !state || state.active !== 'hero' || state.over) return;
  if (state.relic.power.target) {
    const armed = ui.powerArmed;
    clearSelection();
    ui.powerArmed = !armed;
    ui.message = ui.powerArmed ? `Choose a target for ${state.relic.powerName}.` : '';
    sfx.select(); refresh();
  } else if (useHeroPower(state, null)) {
    afterAction();
  }
});
$('btn-help').addEventListener('click', () => { helpReturn = null; showHelp(); });
$('btn-sound').addEventListener('click', (e) => {
  const on = !audioState().soundOn;
  setSound(on);
  e.currentTarget.classList.toggle('off', !on);
  e.currentTarget.textContent = on ? '♪ Sound' : '♪ Muted';
});
$('btn-music').addEventListener('click', (e) => {
  const on = !audioState().musicOn;
  setMusic(on);
  e.currentTarget.classList.toggle('off', !on);
  if (on) startMusic();
});

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (overlayMode === 'help' && (key === 'escape' || key === 'h')) { closeHelp(); return; }
  if (overlayMode) return;
  if (key >= '1' && key <= '8') {
    const inst = state && state.hero.hand[Number(key) - 1];
    if (inst) selectHandCard(inst.uid);
  } else if (['q', 'w', 'e'].includes(key)) {
    const lane = 'qwe'.indexOf(key);
    if (ui.selectedUid !== null && !state.hero.board[lane]) playSelectedToLane(lane);
    else selectAttacker(lane);
  } else if (key === ' ' || key === 'enter') {
    event.preventDefault();
    onEndTurn();
  } else if (key === 'escape') {
    clearSelection(); refresh();
  } else if (key === 'h') {
    helpReturn = null; showHelp();
  } else if (key === 'm') {
    $('btn-sound').click();
  }
});

const tooltip = $('tooltip');
document.addEventListener('mousemove', (event) => {
  const el = event.target.closest && event.target.closest('[data-hand],[data-board]');
  const inst = findInstance(el);
  if (!inst) { tooltip.classList.remove('show'); return; }
  tooltip.innerHTML = tooltipHtml(inst);
  tooltip.classList.add('show');
  const pad = 16;
  tooltip.style.left = `${Math.min(innerWidth - 280, event.clientX + pad)}px`;
  tooltip.style.top = `${Math.max(8, event.clientY - 130)}px`;
});

/* ---------------- boot ---------------- */

startEmberField();
if (shot === 'table' || shot === 'victory' || shot === 'defeat') {
  state = stagedMatch(shot);
  if (shot === 'table') {
    const lance = state.hero.hand.find((c) => c.defId === 'void-lance');
    ui.selectedUid = lance.uid;
    ui.message = 'Void Lance aimed — spells slip past Guard!';
  }
  refresh();
  if (shot !== 'table') showEnd();
} else {
  state = stagedMatch('table'); // a living table behind the title panel
  refresh();
  showTitle();
}
