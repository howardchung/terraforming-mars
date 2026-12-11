import {BoardName} from '../../common/boards/BoardName';
import {SpaceBonus} from '../../common/boards/SpaceBonus';
import {CardName} from '../../common/cards/CardName';
import {Tag} from '../../common/cards/Tag';
import {SpaceId} from '../../common/Types';
import {DEFAULT_GAME_OPTIONS, GameOptions} from '../game/GameOptions';
import {GameCards} from '../GameCards';
import {ICard} from '../cards/ICard';
import {SeededRandom} from '../../common/utils/Random';
import {TharsisBoard} from '../boards/TharsisBoard';

/**
 * Canonical game options for RL training:
 * - Map: Tharsis
 * - 2 Players
 * - Base + Corporate Era + Preludes only
 */
export const RL_TRAINING_GAME_OPTIONS: GameOptions = {
  ...DEFAULT_GAME_OPTIONS,
  boardName: BoardName.THARSIS,
  draftVariant: false,
  initialDraftVariant: false,
  preludeDraftVariant: false,
  ceosDraftVariant: false,
  solarPhaseOption: false,
  shuffleMapOption: false,
  undoOption: false,
  fastModeOption: false,
  showVP: 'all',
  startingCorporations: 2,
  startingPreludes: 4,
  expansions: {
    corpera: true,
    prelude: true,
    prelude2: false,
    venus: false,
    colonies: false,
    turmoil: false,
    promo: false,
    community: false,
    ares: false,
    moon: false,
    pathfinders: false,
    ceo: false,
    starwars: false,
    underworld: false,
    deltaProject: false,
    extras: false,
  },
};

const rlCards = new GameCards(RL_TRAINING_GAME_OPTIONS);

export const CANONICAL_CORP_CARDS: ReadonlyArray<CardName> = rlCards
  .getCorporationCards()
  .map((c) => c.name)
  .sort((a, b) => a.localeCompare(b));

export const CANONICAL_PRELUDE_CARDS: ReadonlyArray<CardName> = rlCards
  .getPreludeCards()
  .map((c) => c.name)
  .sort((a, b) => a.localeCompare(b));

export const CANONICAL_PROJECT_CARDS: ReadonlyArray<CardName> = rlCards
  .getProjectCards()
  .map((c) => c.name)
  .sort((a, b) => a.localeCompare(b));

export const ALL_CANONICAL_CARDS: ReadonlyArray<CardName> = [
  ...CANONICAL_CORP_CARDS,
  ...CANONICAL_PRELUDE_CARDS,
  ...CANONICAL_PROJECT_CARDS,
];

export const CANONICAL_CARDS_BY_NAME = new Map<CardName, ICard>();
for (const c of rlCards.getCorporationCards()) {
  CANONICAL_CARDS_BY_NAME.set(c.name, c);
}
for (const c of rlCards.getPreludeCards()) {
  CANONICAL_CARDS_BY_NAME.set(c.name, c);
}
for (const c of rlCards.getProjectCards()) {
  CANONICAL_CARDS_BY_NAME.set(c.name, c);
}

export const NUM_CORP_CARDS = CANONICAL_CORP_CARDS.length; // 17
export const NUM_PRELUDE_CARDS = CANONICAL_PRELUDE_CARDS.length; // 35
export const NUM_PROJECT_CARDS = CANONICAL_PROJECT_CARDS.length; // 215
export const NUM_TOTAL_CARDS = ALL_CANONICAL_CARDS.length; // 267

export const CARD_TO_INDEX = new Map<CardName, number>(
  ALL_CANONICAL_CARDS.map((name, idx) => [name, idx]),
);

export const PROJECT_CARD_TO_OFFSET = new Map<CardName, number>(
  CANONICAL_PROJECT_CARDS.map((name, idx) => [name, idx]),
);

export const CORP_CARD_TO_OFFSET = new Map<CardName, number>(
  CANONICAL_CORP_CARDS.map((name, idx) => [name, idx]),
);

const referenceBoard = TharsisBoard.newInstance(RL_TRAINING_GAME_OPTIONS, new SeededRandom(0));
export const THARSIS_SPACE_IDS: ReadonlyArray<SpaceId> = referenceBoard.spaces.map((s) => s.id);
export const NUM_BOARD_SPACES = THARSIS_SPACE_IDS.length; // 63
export const SPACE_ID_TO_OFFSET = new Map<SpaceId, number>(
  THARSIS_SPACE_IDS.map((id, idx) => [id, idx]),
);

/** Precomputed neighbor offsets for each Tharsis board space (0..62) for O(1) adjacency lookup. */
export const THARSIS_ADJACENCY: ReadonlyArray<ReadonlyArray<number>> = referenceBoard.spaces.map((space) => {
  const neighbors: Array<number> = [];
  for (const adj of referenceBoard.getAdjacentSpaces(space)) {
    const idx = SPACE_ID_TO_OFFSET.get(adj.id);
    if (idx !== undefined) {
      neighbors.push(idx);
    }
  }
  return neighbors;
});

/** Precomputed per-space bonus counts on Tharsis: [drawCard, plant, steel, titanium] per space (63 * 4). */
export const THARSIS_SPACE_BONUS_COUNTS: Float32Array = (() => {
  const out = new Float32Array(NUM_BOARD_SPACES * 4);
  for (let i = 0; i < referenceBoard.spaces.length; i++) {
    const base = i * 4;
    for (const b of referenceBoard.spaces[i].bonus) {
      if (b === SpaceBonus.DRAW_CARD) {
        out[base] += 1;
      } else if (b === SpaceBonus.PLANT) {
        out[base + 1] += 1;
      } else if (b === SpaceBonus.STEEL) {
        out[base + 2] += 1;
      } else if (b === SpaceBonus.TITANIUM) {
        out[base + 3] += 1;
      }
    }
  }
  return out;
})();

/** Tags that have dedicated card discounts in Base + Corporate Era + Prelude. */
export const RL_DISCOUNT_TAGS: ReadonlyArray<Tag> = [
  Tag.BUILDING,
  Tag.SPACE,
  Tag.SCIENCE,
  Tag.POWER,
  Tag.EARTH,
];

/** Precomputed weighted placement bonus value per Tharsis space (normalized by / 8.0 in StateEncoder). */
export const THARSIS_SPACE_BONUS_VALUES: Float32Array = Float32Array.from(
  referenceBoard.spaces.map((space) => {
    let val = 0;
    for (const b of space.bonus) {
      if (b === SpaceBonus.DRAW_CARD) {
        val += 3.5;
      } else if (b === SpaceBonus.TITANIUM) {
        val += 3.0;
      } else if (b === SpaceBonus.STEEL) {
        val += 2.0;
      } else if (b === SpaceBonus.PLANT) {
        val += 2.0;
      } else {
        val += 1.0;
      }
    }
    return val;
  }),
);

export const STANDARD_PROJECT_CARDS: ReadonlyArray<CardName> = [
  CardName.AQUIFER_STANDARD_PROJECT,
  CardName.CITY_STANDARD_PROJECT,
  CardName.POWER_PLANT_STANDARD_PROJECT,
  CardName.GREENERY_STANDARD_PROJECT,
  CardName.ASTEROID_STANDARD_PROJECT,
  CardName.SELL_PATENTS_STANDARD_PROJECT,
];
export const NUM_STANDARD_PROJECTS = STANDARD_PROJECT_CARDS.length; // 6
export const STANDARD_PROJECT_TO_OFFSET = new Map<CardName, number>(
  STANDARD_PROJECT_CARDS.map((name, idx) => [name, idx]),
);

export const THARSIS_MILESTONES: ReadonlyArray<string> = [
  'Terraformer',
  'Mayor',
  'Gardener',
  'Builder',
  'Planner',
];
export const NUM_MILESTONES = THARSIS_MILESTONES.length; // 5
export const MILESTONE_TO_OFFSET = new Map<string, number>(
  THARSIS_MILESTONES.map((name, idx) => [name, idx]),
);

export const THARSIS_AWARDS: ReadonlyArray<string> = [
  'Landlord',
  'Scientist',
  'Banker',
  'Thermalist',
  'Miner',
];
export const NUM_AWARDS = THARSIS_AWARDS.length; // 5
export const AWARD_TO_OFFSET = new Map<string, number>(
  THARSIS_AWARDS.map((name, idx) => [name, idx]),
);

export const RL_TAGS: ReadonlyArray<Tag> = [
  Tag.BUILDING,
  Tag.SPACE,
  Tag.SCIENCE,
  Tag.POWER,
  Tag.EARTH,
  Tag.JOVIAN,
  Tag.PLANT,
  Tag.MICROBE,
  Tag.ANIMAL,
  Tag.CITY,
  Tag.EVENT,
  Tag.WILD,
];

export const RESOURCE_KEYS = [
  'megacredits',
  'steel',
  'titanium',
  'plants',
  'energy',
  'heat',
] as const;

/**
 * Discrete Action Space Layout (Total = 605 actions):
 * - [0 .. 266]   (267): Play / Select Card (17 Corps + 35 Preludes + 215 Projects)
 * - [267 .. 481] (215): Activate Blue Action on Project Card (0 .. 214)
 * - [482 .. 498] (17) : Activate Corporation Action / Initial Action (0 .. 16)
 * - [499 .. 561] (63) : Select Board Space on Tharsis (0 .. 62)
 * - [562 .. 567] (6)  : Standard Projects (Aquifer, City, Power Plant, Greenery, Asteroid, Sell Patents)
 * - [568 .. 572] (5)  : Claim Milestone (Terraformer, Mayor, Gardener, Builder, Planner)
 * - [573 .. 577] (5)  : Fund Award (Landlord, Scientist, Banker, Thermalist, Miner)
 * - [578]        (1)  : Convert 8 Plants into Greenery
 * - [579]        (1)  : Convert 8 Heat into Temperature
 * - [580]        (1)  : End Turn (after 1st action)
 * - [581]        (1)  : Pass for Generation / Skip Final Greenery
 * - [582]        (1)  : Confirm / Finish Multi-Card Selection
 * - [583 .. 588] (6)  : Select Resource / Production Type (M€, Steel, Titanium, Plants, Energy, Heat)
 * - [589 .. 604] (16) : Generic Option / Amount / Player / Fallback Slots (0 .. 15)
 */
export const ACTION_OFFSET_CARD = 0;
export const ACTION_OFFSET_BLUE_PROJECT = ACTION_OFFSET_CARD + NUM_TOTAL_CARDS; // 267
export const ACTION_OFFSET_CORP_ACTION = ACTION_OFFSET_BLUE_PROJECT + NUM_PROJECT_CARDS; // 482
export const ACTION_OFFSET_SPACE = ACTION_OFFSET_CORP_ACTION + NUM_CORP_CARDS; // 499
export const ACTION_OFFSET_STD_PROJECT = ACTION_OFFSET_SPACE + NUM_BOARD_SPACES; // 562
export const ACTION_OFFSET_MILESTONE = ACTION_OFFSET_STD_PROJECT + NUM_STANDARD_PROJECTS; // 568
export const ACTION_OFFSET_AWARD = ACTION_OFFSET_MILESTONE + NUM_MILESTONES; // 573
export const ACTION_CONVERT_PLANTS = ACTION_OFFSET_AWARD + NUM_AWARDS; // 578
export const ACTION_CONVERT_HEAT = ACTION_CONVERT_PLANTS + 1; // 579
export const ACTION_END_TURN = ACTION_CONVERT_HEAT + 1; // 580
export const ACTION_PASS = ACTION_END_TURN + 1; // 581
export const ACTION_CONFIRM_SELECTION = ACTION_PASS + 1; // 582
export const ACTION_OFFSET_RESOURCE = ACTION_CONFIRM_SELECTION + 1; // 583
export const ACTION_OFFSET_GENERIC = ACTION_OFFSET_RESOURCE + 6; // 589
export const NUM_GENERIC_ACTIONS = 16;
export const ACTION_SPACE_SIZE = ACTION_OFFSET_GENERIC + NUM_GENERIC_ACTIONS; // 605

/**
 * State Vector Dimension (v3 — backwards-compatible append over v2):
 * v2 core [0 .. 2416] (2417 floats):
 * - Global game, tempo, differential & prompt features: 45
 * - Milestones & Awards features: 40 (5 * 4 + 5 * 4)
 * - Self player features: 50
 * - Opponent player features: 50
 * - Board spaces features: 630 (63 * 10: owner/tile + legal target + adjacency + bonus)
 * - Card channels: 1602 (267 * 6: inHand, selectable/staged, playable, selfTableau, oppTableau, unusedBlueActions)
 * v3 appended block [2417 .. 2880] (464 floats):
 * - Global parameter bonus threshold proximity: 5
 * - SelectCard & OrOptions prompt intent: 8
 * - Tag-specific card discounts (5 tags x 2 players): 10
 * - Per-space v3 board features: 441 (63 * 7: adjSelfCity, adjSelfGreenery, adjOppGreenery, emptyCard/Plant/Steel/Titanium)
 * Total = 2881
 */
export const STATE_DIM_V2 = 45 + 40 + 50 + 50 + (NUM_BOARD_SPACES * 10) + (NUM_TOTAL_CARDS * 6); // 2417
export const STATE_DIM_V3_EXTRA = 5 + 8 + (RL_DISCOUNT_TAGS.length * 2) + (NUM_BOARD_SPACES * 7); // 464
export const STATE_DIM = STATE_DIM_V2 + STATE_DIM_V3_EXTRA; // 2881
