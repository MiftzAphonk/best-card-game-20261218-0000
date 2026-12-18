// render.js — turns match state into the table you see: hero plates, the
// Warden’s card backs, three lanes a side, your fanned hand, the chronicle,
// floating damage numbers and tooltips. Pure presentation; rules live in engine.js.

import { FACTIONS, KEYWORD_TEXT } from './cards.js';
import { LANES, defOf, costOf, canAfford } from './engine.js';

const $ = (id) => document.getElementById(id);
const stripTags = (html) => html.replace(/<[^>]+>/g, '');

const BADGES = [
  [(c) => c.keywords.includes('guard'), '🛡️', 'Guard'],
  [(c) => c.wardUp, '✦', 'Ward up'],
  [(c) => c.poison > 0, '☠️', 'Poisoned'],
  [(c) => c.frozen, '❄️', 'Frozen'],
  [(c) => c.keywords.includes('venom'), '🐍', 'Venom'],
];

/** One card face. opts: {board, selected, targetable, ready, spent, hotkey, cost, affordable, justPlayed} */
export function cardHtml(inst, opts = {}) {
  const def = defOf(inst);
  const fac = FACTIONS[def.faction];
  const classes = ['card', `f-${def.faction}`, def.type];
  if (opts.board) classes.push('on-board');
  if (opts.selected) classes.push('selected');
  if (opts.targetable) classes.push('targetable');
  if (opts.ready) classes.push('ready');
  if (opts.spent) classes.push('spent');
  if (inst.sick && opts.board) classes.push('sick');
  if (opts.affordable === false) classes.push('unaffordable');
  if (opts.justPlayed) classes.push('just-played');
  if (opts.kindled) classes.push('kindled');
  const cost = opts.cost !== undefined ? opts.cost : def.cost;
  const badges = opts.board
    ? BADGES.filter(([test]) => test(inst)).map(([, icon, label]) =>
        `<span class="badge" title="${label}">${icon}</span>`).join('')
    : '';
  const stats = def.type === 'creature'
    ? `<div class="stat atk ${inst.atk > def.atk ? 'buffed' : ''}" title="Attack">${inst.atk}</div>
       <div class="stat hp ${inst.hp < inst.maxHp ? 'hurt' : ''} ${inst.maxHp > def.hp ? 'buffed' : ''}" title="Health">${inst.hp}</div>`
    : '';
  return `<div class="${classes.join(' ')}" data-uid="${inst.uid}" ${opts.attrs || ''}
      style="${opts.style || ''}" role="button" aria-label="${def.name}">
    <div class="frame"></div>
    <div class="cost ${cost < def.cost ? 'cheap' : ''}" title="Energy cost">${cost}</div>
    <div class="name">${def.name}</div>
    <div class="art">${def.icon}</div>
    <div class="badges">${badges}</div>
    <div class="kind">${fac.icon} ${fac.name} ${def.type}</div>
    <div class="text">${opts.board ? boardSummary(inst) : def.text}</div>
    ${stats}
    ${opts.hotkey ? `<div class="hotkey">${opts.hotkey}</div>` : ''}
  </div>`;
}

/** Board creatures show their live keywords/status; full text is in the tooltip. */
function boardSummary(inst) {
  const parts = inst.keywords.map((k) => `<b>${k[0].toUpperCase()}${k.slice(1)}</b>`);
  if (inst.poison > 0) parts.push(`☠${inst.poison}`);
  if (inst.frozen) parts.push('❄ Frozen');
  if (inst.sick) parts.push('💤');
  return parts.join(' · ') || '<i>Ready to strike</i>';
}

/** Tooltip body for a card instance: rules text plus keyword glossary. */
export function tooltipHtml(inst) {
  const def = defOf(inst);
  const fac = FACTIONS[def.faction];
  const keys = def.keywords.map((k) => `<div>• ${KEYWORD_TEXT[k]}</div>`).join('');
  const stats = def.type === 'creature' ? ` · ⚔ ${inst.atk} / ❤ ${inst.hp}` : '';
  return `<div class="tt-kind">${fac.icon} ${fac.name} ${def.type} · cost ${def.cost}${stats}</div>
    <b>${def.icon} ${def.name}</b><div>${stripTags(def.text)}</div>${keys}
    <div style="opacity:.75;font-style:italic">${fac.motto}</div>`;
}

function heroPlateHtml(state, side, ui) {
  const p = state[side];
  const isFoe = side === 'foe';
  const gems = Array.from({ length: p.maxEnergy }, (_, i) =>
    `<span class="gem ${i < p.energy ? '' : 'spent'}"></span>`).join('');
  const targetable = ui.targets && ui.targets.has(`${side}:face`);
  return `<div class="portrait">${isFoe ? '🦉' : '🔥'}</div>
    <div>
      <div class="hero-name">${isFoe ? p.name : 'You, the Kindler'}</div>
      <div class="hero-sub">${isFoe ? 'Keeper of the cold lanes' : `Relic · ${state.relic.name}`}</div>
      <div class="life-row">
        <span class="life-orb" title="Life">❤ ${Math.max(0, p.life)}</span>
        ${p.armor > 0 ? `<span class="armor-orb" title="Armor">🛡 ${p.armor}</span>` : ''}
        <span class="energy" title="Energy">${gems}</span>
        <span class="energy-label">${p.energy}/${p.maxEnergy} ⚡</span>
      </div>
    </div>`;
}

/**
 * Paint the whole table. ui: { selectedUid, selectedLane, openLanes:Set,
 * targets:Set of "side:lane"|"side:face", busy, message }
 */
export function renderTable(state, ui = {}) {
  const foePlate = $('foe-plate');
  const heroPlate = $('hero-plate');
  foePlate.innerHTML = heroPlateHtml(state, 'foe', ui);
  heroPlate.innerHTML = heroPlateHtml(state, 'hero', ui);
  foePlate.classList.toggle('targetable', !!(ui.targets && ui.targets.has('foe:face')));
  heroPlate.classList.toggle('targetable', !!(ui.targets && ui.targets.has('hero:face')));
  foePlate.dataset.fxAnchor = 'foe:-1';
  heroPlate.dataset.fxAnchor = 'hero:-1';
  foePlate.dataset.face = 'foe';
  heroPlate.dataset.face = 'hero';

  // The Warden’s hand: ornate backs, faction showing; costs only via Void Lens.
  const foeHand = state.foe.hand;
  $('foe-hand').innerHTML = foeHand.map((inst, i) => {
    const def = defOf(inst);
    const tilt = (i - (foeHand.length - 1) / 2) * 4;
    const pip = state.relic.id === 'void-lens' ? `<span class="pip">${def.cost}</span>` : '';
    return `<div class="card-back" style="--tilt:${tilt}deg;--lift:${Math.abs(tilt) * 0.7}px"
      title="The Warden holds ${foeHand.length} cards">${pip}<span class="suit">${FACTIONS[def.faction].icon}</span></div>`;
  }).join('') || '<div style="color:var(--ink-dim);font-style:italic;padding-top:16px">The Warden’s hand is empty</div>';
  $('foe-piles').innerHTML = `Deck <b>${state.foe.deck.length}</b><br>Discard <b>${state.foe.discard.length}</b>`;
  $('hero-piles').innerHTML = `Deck <b>${state.hero.deck.length}</b> · Discard <b>${state.hero.discard.length}</b>`;

  for (const side of ['foe', 'hero']) {
    $(`${side}-board`).innerHTML = state[side].board.map((inst, lane) => {
      const open = side === 'hero' && ui.openLanes && ui.openLanes.has(lane);
      let inner;
      if (inst) {
        const ready = side === 'hero' && state.active === 'hero' && !ui.busy
          && !inst.spent && !inst.sick && inst.atk > 0 && !state.over;
        inner = cardHtml(inst, {
          board: true, ready,
          spent: inst.spent || inst.sick,
          selected: side === 'hero' && ui.selectedLane === lane,
          targetable: !!(ui.targets && ui.targets.has(`${side}:${lane}`)),
          justPlayed: ui.justPlayedUid === inst.uid,
          kindled: ui.kindledUid === inst.uid,
          attrs: `data-board="${side}:${lane}" data-fx-anchor="${side}:${lane}"`,
        });
      } else {
        inner = `<div class="slot" data-slot="${side}:${lane}" data-fx-anchor="${side}:${lane}">${LANES[lane][0]}</div>`;
      }
      return `<div class="lane ${open ? 'open-target' : ''}" data-lane="${LANES[lane]} lane">${inner}</div>`;
    }).join('');
  }

  // Your hand, fanned; unaffordable cards dim, hotkeys numbered.
  const hand = state.hero.hand;
  $('hero-hand').innerHTML = hand.map((inst, i) => {
    const tilt = (i - (hand.length - 1) / 2) * 3.2;
    return cardHtml(inst, {
      cost: costOf(state, 'hero', inst),
      affordable: canAfford(state, 'hero', inst) && state.active === 'hero' && !ui.busy,
      selected: ui.selectedUid === inst.uid,
      hotkey: i < 8 ? String(i + 1) : '',
      style: `--tilt:${tilt}deg;--lift:${Math.abs(tilt) * 1.15 - 7}px;z-index:${i + 1}`,
      attrs: `data-hand="${inst.uid}"`,
    });
  }).join('') || '<div style="color:var(--ink-dim);font-style:italic;padding-bottom:70px">Your hand is empty — the deck will provide.</div>';

  $('turn-banner').textContent = state.over
    ? (state.winner === 'hero' ? '🏆 Victory' : state.winner === 'draw' ? '🤝 A draw' : '🌑 Defeat')
    : state.active === 'hero' ? `⚔ Your turn ${state.turn}` : '🦉 Warden’s turn';
  const played = state.hero.cardsThisTurn % 3;
  $('combo-meter').innerHTML = state.active === 'hero' && !state.over
    ? `Flourish ${[0, 1, 2].map((i) => `<span class="combo-dot ${i < played ? 'lit' : ''}"></span>`).join('')} <span>3rd card draws</span>`
    : '';
  const last = state.log[state.log.length - 1];
  $('ticker').textContent = ui.message || (last ? stripTags(last.html) : '');

  const endBtn = $('btn-end');
  endBtn.disabled = state.active !== 'hero' || ui.busy || state.over;
  endBtn.textContent = state.active === 'hero' ? 'End Turn ▸' : 'Warden thinks…';

  const power = $('btn-power');
  const relic = state.relic;
  power.innerHTML = `<b>${relic.icon} ${relic.powerName} · ${relic.powerCost}⚡</b><span>${relic.powerText}</span>`;
  power.disabled = state.active !== 'hero' || ui.busy || state.over
    || state.hero.powerUsed || state.hero.energy < relic.powerCost;
  power.classList.toggle('armed', !!ui.powerArmed);

  const logEl = $('log');
  logEl.innerHTML = state.log.slice(-40).map((e) => `<li class="${e.cls}">${e.html}</li>`).join('');
  logEl.scrollTop = logEl.scrollHeight;
}

/** Float damage/heal numbers and particle bursts where the action happened. */
export function playFx(state) {
  const layer = $('fx-layer');
  const events = state.fx.splice(0, state.fx.length);
  let justPlayedUid = null;
  for (const ev of events) {
    const anchor = document.querySelector(`[data-fx-anchor="${ev.side}:${ev.lane}"]`)
      || document.querySelector(`[data-fx-anchor="${ev.side}:-1"]`);
    if (!anchor) continue;
    const rect = anchor.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (ev.text) {
      const el = document.createElement('div');
      el.className = `floater ${ev.kind === 'heal' ? 'heal' : ev.kind === 'buff' ? 'buff' : ev.kind === 'info' || ev.kind === 'spell' ? 'info' : ''}`;
      el.textContent = ev.text;
      el.style.left = `${x}px`;
      el.style.top = `${y - 10}px`;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 1150);
    }
    if (ev.kind === 'damage' || ev.kind === 'death' || ev.kind === 'play') {
      const colors = ev.kind === 'play' ? ['#ffd97a', '#ff9d5c', '#fff3cf'] : ['#ff7a4d', '#ffb03a', '#ff5a3c'];
      for (let i = 0; i < 14; i++) {
        const p = document.createElement('div');
        p.className = 'burst';
        const angle = (i / 14) * Math.PI * 2;
        const dist = 42 + Math.random() * 52;
        p.style.left = `${x}px`; p.style.top = `${y}px`;
        p.style.background = colors[i % colors.length];
        p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
        p.style.setProperty('--dy', `${Math.sin(angle) * dist - 18}px`);
        layer.appendChild(p);
        setTimeout(() => p.remove(), 800);
      }
    }
    if (ev.kind === 'attack') {
      const card = anchor.closest('.card') || anchor;
      card.classList.add(ev.side === 'hero' ? 'lunge-up' : 'lunge-down');
      setTimeout(() => card.classList.remove('lunge-up', 'lunge-down'), 480);
    }
    if (ev.kind === 'damage' && ev.lane >= 0) {
      anchor.classList.add('shake');
      setTimeout(() => anchor.classList.remove('shake'), 430);
    }
  }
  return justPlayedUid;
}

/** Rising ember particles behind the table. */
export function startEmberField() {
  const canvas = $('embers');
  const g = canvas.getContext('2d');
  let w = 0; let h = 0;
  const resize = () => { w = canvas.width = innerWidth; h = canvas.height = innerHeight; };
  resize();
  addEventListener('resize', resize);
  const motes = Array.from({ length: 70 }, () => ({
    x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.2,
    speed: 0.00025 + Math.random() * 0.0008, sway: Math.random() * Math.PI * 2,
  }));
  (function frame(t) {
    g.clearRect(0, 0, w, h);
    for (const m of motes) {
      m.y -= m.speed;
      if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); }
      const x = (m.x + Math.sin(t / 1600 + m.sway) * 0.008) * w;
      const y = m.y * h;
      const grad = g.createRadialGradient(x, y, 0, x, y, m.r * 4);
      grad.addColorStop(0, 'rgba(255,190,90,0.85)');
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, m.r * 4, 0, Math.PI * 2); g.fill();
    }
    requestAnimationFrame(frame);
  })(0);
}
