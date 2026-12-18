// cards.js — the four factions, every card in Emberfall Duel, relics and deck recipes.
// All names, creatures and flavour are original to this game.
//
// Card shape: { id, name, faction, cost, type, atk, hp, icon, keywords, effect, text }
//   keywords: guard (must be attacked first) · swift (attacks at once) ·
//             venom (destroys any creature it wounds) · ward (ignores the first wound)
//   effect:   { kind, amount, target? } resolved by engine.js on play.

export const FACTIONS = {
  ember: { name: 'Ember', icon: '🔥', motto: 'Burn bright, burn first.' },
  tide:  { name: 'Tide',  icon: '🌊', motto: 'The deep remembers.' },
  thorn: { name: 'Thorn', icon: '🌿', motto: 'Grow over every ruin.' },
  void:  { name: 'Void',  icon: '✦',  motto: 'It was never empty.' },
};

export const KEYWORD_TEXT = {
  guard: 'Guard — enemies must attack this first.',
  swift: 'Swift — can attack the turn it arrives.',
  venom: 'Venom — destroys any creature it wounds.',
  ward: 'Ward — ignores the first wound it takes.',
};

const C = (id, name, faction, cost, atk, hp, icon, keywords, effect, text) =>
  ({ id, name, faction, cost, type: 'creature', atk, hp, icon, keywords, effect, text });
const S = (id, name, faction, cost, icon, effect, text) =>
  ({ id, name, faction, cost, type: 'spell', atk: 0, hp: 0, icon, keywords: [], effect, text });

export const CARDS = [
  // ---- Ember: aggression, burn, going face ----
  C('cinder-imp', 'Cinder Imp', 'ember', 1, 2, 1, '👺', ['swift'], null,
    '<b>Swift.</b> Already swinging.'),
  C('ash-hound', 'Ash Hound', 'ember', 2, 3, 2, '🐺', [], { kind: 'burnFace', amount: 1 },
    'Arrival: deal <b>1</b> to the enemy hero.'),
  C('forge-brute', 'Forge Brute', 'ember', 3, 4, 3, '🦍', [], null,
    'It has never once knocked.'),
  C('ember-phoenix', 'Ember Phoenix', 'ember', 5, 5, 4, '🦅', ['swift'], { kind: 'burnAll', amount: 1 },
    '<b>Swift.</b> Arrival: deal <b>1</b> to every enemy creature.'),
  C('magma-titan', 'Magma Titan', 'ember', 7, 8, 7, '🌋', ['guard'], { kind: 'burnFace', amount: 3 },
    '<b>Guard.</b> Arrival: deal <b>3</b> to the enemy hero.'),
  S('spark-lash', 'Spark Lash', 'ember', 1, '⚡', { kind: 'damage', amount: 2, target: 'any' },
    'Deal <b>2</b> to any creature or hero.'),
  S('falling-star', 'Falling Star', 'ember', 4, '☄️', { kind: 'damageAll', amount: 2 },
    'Deal <b>2</b> to every enemy creature.'),
  S('kindle-the-pyres', 'Kindle the Pyres', 'ember', 2, '🕯️', { kind: 'buffAll', amount: 1 },
    'Your creatures gain <b>+1/+1</b>.'),

  // ---- Tide: draw, freeze, control ----
  C('pearl-sprite', 'Pearl Sprite', 'tide', 1, 1, 2, '🧚', [], { kind: 'draw', amount: 1 },
    'Arrival: draw a card.'),
  C('reef-warden', 'Reef Warden', 'tide', 2, 1, 4, '🐢', ['guard'], null,
    '<b>Guard.</b> The reef does not hurry.'),
  C('mist-serpent', 'Mist Serpent', 'tide', 3, 3, 3, '🐍', [], { kind: 'freezeStrongest', amount: 1 },
    'Arrival: <b>freeze</b> the strongest enemy creature (it skips its next attack).'),
  C('tide-oracle', 'Tide Oracle', 'tide', 4, 3, 5, '🔮', [], { kind: 'draw', amount: 2 },
    'Arrival: draw <b>2</b> cards.'),
  C('abyss-leviathan', 'Abyss Leviathan', 'tide', 7, 7, 9, '🐋', ['guard'], { kind: 'draw', amount: 1 },
    '<b>Guard.</b> Arrival: draw a card.'),
  S('frost-bite', 'Frost Bite', 'tide', 2, '❄️', { kind: 'damageFreeze', amount: 2, target: 'enemyCreature' },
    'Deal <b>2</b> to an enemy creature and <b>freeze</b> it.'),
  S('second-wind', 'Second Wind', 'tide', 2, '💨', { kind: 'draw', amount: 2 },
    'Draw <b>2</b> cards.'),
  S('tidal-aegis', 'Tidal Aegis', 'tide', 1, '🛡️', { kind: 'armor', amount: 5 },
    'Gain <b>5 Armor</b>.'),

  // ---- Thorn: growth, healing, poison ----
  C('sproutling', 'Sproutling', 'thorn', 1, 1, 3, '🌱', [], { kind: 'heal', amount: 2 },
    'Arrival: restore <b>2</b> life to your hero.'),
  C('briar-boar', 'Briar Boar', 'thorn', 2, 2, 3, '🐗', ['venom'], null,
    '<b>Venom.</b> Mind the tusks. Mind them twice.'),
  C('grove-keeper', 'Grove Keeper', 'thorn', 3, 2, 5, '🦉', ['guard'], { kind: 'heal', amount: 3 },
    '<b>Guard.</b> Arrival: restore <b>3</b> life.'),
  C('spore-mother', 'Spore Mother', 'thorn', 4, 3, 4, '🍄', [], { kind: 'poisonAll', amount: 1 },
    'Arrival: <b>poison 1</b> every enemy creature (1 damage each turn).'),
  C('elder-treant', 'Elder Treant', 'thorn', 6, 6, 8, '🌳', ['guard'], { kind: 'buffAll', amount: 1 },
    '<b>Guard.</b> Arrival: your other creatures gain <b>+1/+1</b>.'),
  S('renewal-rain', 'Renewal Rain', 'thorn', 2, '🌧️', { kind: 'heal', amount: 6 },
    'Restore <b>6</b> life to your hero.'),
  S('venom-dart', 'Venom Dart', 'thorn', 1, '🎯', { kind: 'poison', amount: 2, target: 'enemyCreature' },
    '<b>Poison 2</b> an enemy creature.'),
  S('wild-growth', 'Wild Growth', 'thorn', 3, '🌻', { kind: 'buffAll', amount: 2 },
    'Your creatures gain <b>+2/+2</b>.'),

  // ---- Void: wards, theft of tempo, big finishers ----
  C('gloom-moth', 'Gloom Moth', 'void', 1, 2, 1, '🦋', ['ward'], null,
    '<b>Ward.</b> It is not quite there.'),
  C('hollow-knight', 'Hollow Knight', 'void', 3, 3, 4, '♞', ['ward'], null,
    '<b>Ward.</b> The armour remembers a knight.'),
  C('star-eater-whelp', 'Star-Eater Whelp', 'void', 4, 5, 3, '🐲', ['swift'], null,
    '<b>Swift.</b> It snacks on constellations.'),
  C('umbral-reaper', 'Umbral Reaper', 'void', 5, 5, 5, '💀', ['venom'], { kind: 'heal', amount: 2 },
    '<b>Venom.</b> Arrival: restore <b>2</b> life.'),
  C('the-last-comet', 'The Last Comet', 'void', 8, 9, 9, '🌠', ['ward', 'swift'], { kind: 'burnFace', amount: 2 },
    '<b>Ward, Swift.</b> Arrival: deal <b>2</b> to the enemy hero.'),
  S('void-lance', 'Void Lance', 'void', 3, '🗡️', { kind: 'damage', amount: 4, target: 'any' },
    'Deal <b>4</b> to any creature or hero.'),
  S('eclipse', 'Eclipse', 'void', 5, '🌑', { kind: 'damageAll', amount: 3 },
    'Deal <b>3</b> to every enemy creature.'),
  S('stolen-moment', 'Stolen Moment', 'void', 0, '⏳', { kind: 'energy', amount: 2 },
    'Gain <b>2 energy</b> this turn.'),
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/** Relics: chosen on the title screen; each bends the duel and grants a hero power. */
export const RELICS = [
  {
    id: 'ember-heart', name: 'Ember Heart', icon: '❤️‍🔥',
    text: '+3 life. Your burn hits for +1.',
    powerName: 'Ember Spark', powerCost: 2, powerText: 'Deal 2 to any creature or hero.',
    power: { kind: 'damage', amount: 2, target: 'any' }, lifeBonus: 3, burnBonus: 1,
  },
  {
    id: 'tide-pearl', name: 'Tide Pearl', icon: '🫧',
    text: 'Start with an extra card. Spells cost 1 less (min 0).',
    powerName: 'Pearl Insight', powerCost: 2, powerText: 'Draw a card.',
    power: { kind: 'draw', amount: 1 }, extraCard: 1, spellDiscount: 1,
  },
  {
    id: 'thorn-crown', name: 'Thorn Crown', icon: '👑',
    text: 'Your creatures arrive with +0/+1.',
    powerName: 'Briar Mend', powerCost: 2, powerText: 'Restore 3 life and gain 2 Armor.',
    power: { kind: 'mend', amount: 3 }, creatureHpBonus: 1,
  },
  {
    id: 'void-lens', name: 'Void Lens', icon: '👁️',
    text: '+2 energy on your first turn. See the Warden’s hand costs.',
    powerName: 'Void Glimpse', powerCost: 1, powerText: 'Deal 1 to an enemy creature and freeze it.',
    power: { kind: 'damageFreeze', amount: 1, target: 'enemyCreature' }, firstEnergy: 2,
  },
];
export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));

/** Difficulty: the Warden’s life, deck temper and how sharply it thinks. */
export const DIFFICULTIES = {
  novice: { name: 'Novice Warden', life: 22, blurb: '22 life · learning the lanes', mistakes: 0.45, deckBias: 'gentle', powerDamage: 1 },
  adept:  { name: 'Adept Warden',  life: 26, blurb: '26 life · a fair duel', mistakes: 0.15, deckBias: 'balanced', powerDamage: 1 },
  archon: { name: 'Archon Warden', life: 30, blurb: '30 life · ruthless trades', mistakes: 0.0, deckBias: 'ruthless', powerDamage: 2 },
};

/**
 * A 21-card core deck; the draft adds 3 more for 24.
 * Both duelists draw from the same pool — the Warden’s bias swaps a few cards.
 */
export function coreDeckIds(bias = 'balanced') {
  const base = [
    'cinder-imp', 'cinder-imp', 'pearl-sprite', 'sproutling', 'gloom-moth',
    'ash-hound', 'reef-warden', 'briar-boar', 'spark-lash', 'tidal-aegis',
    'forge-brute', 'mist-serpent', 'grove-keeper', 'hollow-knight', 'frost-bite',
    'tide-oracle', 'spore-mother', 'kindle-the-pyres', 'second-wind',
    'ember-phoenix', 'umbral-reaper',
  ];
  if (bias === 'gentle') {
    return base.map((id) => (id === 'umbral-reaper' ? 'renewal-rain' : id === 'ember-phoenix' ? 'venom-dart' : id));
  }
  if (bias === 'ruthless') {
    return [...base.slice(0, 19), 'falling-star', 'void-lance'];
  }
  return base;
}

/** Cards offered in the draft: the whole pool, weighted toward the exciting end. */
export function draftPoolIds() {
  return CARDS.map((c) => c.id);
}

/** Effective cost for a side, after relic discounts. */
export function effectiveCost(def, relic) {
  let cost = def.cost;
  if (relic && def.type === 'spell' && relic.spellDiscount) cost -= relic.spellDiscount;
  return Math.max(0, cost);
}
