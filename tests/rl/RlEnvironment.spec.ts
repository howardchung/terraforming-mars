import {expect} from 'chai';
import {
  ACTION_CONVERT_HEAT,
  ACTION_CONVERT_PLANTS,
  ACTION_END_TURN,
  ACTION_OFFSET_STD_PROJECT,
  ACTION_PASS,
  ACTION_SPACE_SIZE,
  ALL_CANONICAL_CARDS,
  RL_TRAINING_GAME_OPTIONS,
  STATE_DIM,
  STATE_DIM_V2,
} from '../../src/server/rl/CardIndex';
import {RlGameEnvironment, scoreRusherActions, selectHeuristicAction, selectRusherAction} from '../../src/server/rl/RlEnvironment';
import {decodeActionSpace, DecodedActionSpace} from '../../src/server/rl/ActionCodec';
import {encodeGameState} from '../../src/server/rl/StateEncoder';
import {PolicyNetwork} from '../../src/server/rl/PolicyNetwork';
import {EarthOffice} from '../../src/server/cards/base/EarthOffice';
import {SpaceStation} from '../../src/server/cards/base/SpaceStation';
import {TileType} from '../../src/common/TileType';
import {SelectCard} from '../../src/server/inputs/SelectCard';
import {OrOptions} from '../../src/server/inputs/OrOptions';
import {SelectOption} from '../../src/server/inputs/SelectOption';
import {setOxygenLevel, setTemperature} from '../TestingUtils';
import {BoardName} from '../../src/common/boards/BoardName';
import {ApiRl} from '../../src/server/routes/ApiRl';
import {Database} from '../../src/server/database/Database';
import {GameLoader} from '../../src/server/database/GameLoader';
import {MockResponse} from '../routes/HttpMocks';
import {RouteTestScaffolding} from '../routes/RouteTestScaffolding';

describe('RL Framework (Tharsis 2P Base + Corporate Era + Preludes)', function() {
  this.timeout(10000);

  it('verifies RL training game options and dimensions', () => {
    expect(RL_TRAINING_GAME_OPTIONS.boardName).to.eq(BoardName.THARSIS);
    expect(RL_TRAINING_GAME_OPTIONS.expansions.corpera).to.be.true;
    expect(RL_TRAINING_GAME_OPTIONS.expansions.prelude).to.be.true;
    expect(RL_TRAINING_GAME_OPTIONS.expansions.venus).to.be.false;
    expect(RL_TRAINING_GAME_OPTIONS.expansions.colonies).to.be.false;
    expect(RL_TRAINING_GAME_OPTIONS.expansions.turmoil).to.be.false;
    expect(ALL_CANONICAL_CARDS.length).to.eq(267);
    expect(STATE_DIM_V2).to.eq(2417);
    expect(STATE_DIM).to.eq(2881);
    expect(ACTION_SPACE_SIZE).to.eq(605);
  });

  it('runs a complete 2-player Tharsis game to phase=end using RlGameEnvironment without any database writes', () => {
    const db = Database.getInstance();
    let dbWriteCount = 0;
    const origSaveGame = db.saveGame.bind(db);
    const origSaveResults = db.saveGameResults.bind(db);
    const origMarkFinished = db.markFinished.bind(db);

    db.saveGame = async (game) => {
      dbWriteCount++;
      return origSaveGame(game);
    };
    db.saveGameResults = (...args) => {
      dbWriteCount++;
      return origSaveResults(...args);
    };
    db.markFinished = async (gameId) => {
      dbWriteCount++;
      return origMarkFinished(gameId);
    };

    try {
      const env = new RlGameEnvironment('rl_spec_test', true);
      const obs0 = env.reset(12345);
      expect(GameLoader.isTrainingGame(env.game.id)).to.be.true;
      expect(obs0.state.length).to.eq(STATE_DIM);
      expect(obs0.mask.length).to.eq(ACTION_SPACE_SIZE);
      expect(obs0.legalActionIndices.length).to.be.greaterThan(0);

      let obs = obs0;
      let steps = 0;
      while (!obs.done && steps < 2000) {
        const pIdx = obs.activePlayerIndex;
        const decoded = decodeActionSpace(env.players[pIdx], env.stagings[pIdx]);
        const action = selectHeuristicAction(env.players[pIdx], decoded);
        obs = env.step(action);
        steps++;
      }

      expect(obs.done).to.be.true;
      expect(env.game.phase).to.eq('end');
      expect(obs.generation).to.be.greaterThan(1);
      expect(dbWriteCount).to.eq(0);
    } finally {
      db.saveGame = origSaveGame;
      db.saveGameResults = origSaveResults;
      db.markFinished = origMarkFinished;
    }
  });

  it('evaluates PolicyNetwork forward pass and masked action selection', () => {
    const env = new RlGameEnvironment('rl_policy_test', false);
    const obs = env.reset(42);
    const net = new PolicyNetwork();
    const decision = net.evaluate(new Float32Array(obs.state), obs.mask, 'greedy');
    expect(obs.legalActionIndices).to.include(decision.actionIndex);
    expect(decision.topActions.length).to.be.greaterThan(0);
  });

  it('creates AI vs AI and Human vs AI matches via ApiRl and advances AI turns', async () => {
    const scaffolding = new RouteTestScaffolding();
    const resPost = new MockResponse();
    scaffolding.url = '/api/rl';

    const postPromise = scaffolding.post(ApiRl.INSTANCE, resPost);
    const emitPromise = Promise.resolve().then(() => {
      scaffolding.req.emitString(JSON.stringify({
        action: 'start_match',
        mode: 'ai_vs_ai',
        ai1Type: 'rl',
        ai2Type: 'heuristic',
        delayMs: 20,
      }));
      scaffolding.req.emitter.emit('end');
    });
    await Promise.all([emitPromise, postPromise]);

    const postData = JSON.parse(resPost.content);
    expect(postData.ok).to.be.true;
    expect(postData.spectatorId).to.be.a('string');

    // Wait 300ms for AgentManager to execute AI actions
    await new Promise((r) => setTimeout(r, 300));

    const resGet = new MockResponse();
    scaffolding.url = `/api/rl?participantId=${postData.spectatorId}`;
    await ApiRl.INSTANCE.get(scaffolding.req, resGet, scaffolding.ctx);
    const getData = JSON.parse(resGet.content);
    expect(getData.found).to.be.true;
    expect(getData.aiState.hasAi).to.be.true;
    expect(getData.aiState.lastDecision).to.not.be.null;
    expect(getData.aiState.lastDecision.chosenLabel).to.be.a('string');
    expect(getData.aiState.lastDecision.winProbability).to.be.a('number');
    expect(getData.aiState.players[0].winProbability).to.be.a('number');
    expect(getData.aiState.players[0].winProbability).to.be.within(0, 1);
    expect(getData.aiState.decisionHistory).to.be.an('array');
    expect(getData.aiState.decisionHistory.length).to.be.greaterThan(0);
    const firstDecision = getData.aiState.decisionHistory[0];
    expect(firstDecision.chosenLabel).to.be.a('string');
    expect(firstDecision.availableMoves).to.be.an('array');
    expect(firstDecision.availableMoves.length).to.be.greaterThan(0);
    expect(firstDecision.availableMoves[0].label).to.be.a('string');
    expect(firstDecision.availableMoves[0].score).to.be.a('number');
    expect(firstDecision.availableMoves[0].probability).to.be.a('number');
  });

  it('evaluates Rusher agent scoring and prioritizes terraforming actions', () => {
    const env = new RlGameEnvironment('test_rusher_eval', false);
    env.resetGame(123, ['Rusher-Red', 'Rusher-Blue']);
    const player = env.players[0];

    const mockMask = new Array(ACTION_SPACE_SIZE).fill(false);
    mockMask[ACTION_CONVERT_PLANTS] = true;
    mockMask[ACTION_CONVERT_HEAT] = true;
    mockMask[ACTION_OFFSET_STD_PROJECT + 4] = true; // Asteroid
    mockMask[ACTION_OFFSET_STD_PROJECT + 1] = true; // City
    mockMask[ACTION_END_TURN] = true;
    mockMask[ACTION_PASS] = true;

    const mockDecoded: DecodedActionSpace = {
      mask: mockMask,
      bindings: new Map(),
      promptTitle: 'Take Action',
    };

    const scored = scoreRusherActions(player, mockDecoded);
    expect(scored.length).to.eq(6);

    // Heat and plant conversion should be top scores (> 160)
    const plantScore = scored.find((s) => s.actionIndex === ACTION_CONVERT_PLANTS)!.score;
    const heatScore = scored.find((s) => s.actionIndex === ACTION_CONVERT_HEAT)!.score;
    const asteroidScore = scored.find((s) => s.actionIndex === ACTION_OFFSET_STD_PROJECT + 4)!.score;
    const cityScore = scored.find((s) => s.actionIndex === ACTION_OFFSET_STD_PROJECT + 1)!.score;
    const endTurnScore = scored.find((s) => s.actionIndex === ACTION_END_TURN)!.score;

    expect(plantScore).to.be.greaterThan(160);
    expect(heatScore).to.be.greaterThan(160);
    expect(asteroidScore).to.be.greaterThan(120);
    expect(cityScore).to.be.lessThan(20);
    expect(endTurnScore).to.be.lessThan(40);
    expect(asteroidScore).to.be.greaterThan(cityScore);

    const chosen = selectRusherAction(player, mockDecoded);
    expect([ACTION_CONVERT_PLANTS, ACTION_CONVERT_HEAT]).to.include(chosen);
  });

  it('runs game steps with rusher policy', () => {
    const env = new RlGameEnvironment('test_rusher_run', false);
    env.resetGame(777, ['Rusher-P1', 'Rusher-P2']);

    let steps = 0;
    while (!env.isDone() && steps < 50) {
      steps++;
      const activeIdx = env.getActivePlayerIndex();
      const dec = env.getDecoded();
      const action = selectRusherAction(env.players[activeIdx], dec);
      env.applyAction(action);
      expect(env.getActivePlayerIndex()).to.be.oneOf([0, 1]);
    }
    expect(steps).to.be.greaterThan(0);
  });

  it('encodes v2 state features cleanly (prompt stage, board bonuses, separated card channels)', () => {
    const env = new RlGameEnvironment('test_v2_state_enc', false);
    const obs = env.reset(2025, ['V2-Red', 'V2-Blue']);
    expect(obs.state.length).to.eq(STATE_DIM);
    expect(obs.state.every((v) => Number.isFinite(v))).to.be.true;

    // Initial prompt stage should be 'corp' -> global index 33 (25 + 8 differentials) = 1.0
    expect(obs.state[33]).to.eq(1.0);
    // Board bonus channel (slot + 9) should have non-zero entries on empty bonus spaces
    const boardBase = 45 + 40 + 50 + 50;
    let nonZeroBonuses = 0;
    for (let s = 0; s < 63; s++) {
      if (obs.state[boardBase + s * 10 + 9] > 0) {
        nonZeroBonuses++;
      }
    }
    expect(nonZeroBonuses).to.be.greaterThan(20);

    // Channel 1 (selectable/staged) should contain dealt initial cards (0.5),
    // while Channel 0 (in-hand) should be empty during initial selection.
    const ch0Base = boardBase + 63 * 10;
    const ch1Base = ch0Base + 267;
    let ch0Count = 0;
    let ch1Count = 0;
    for (let i = 0; i < 267; i++) {
      if (obs.state[ch0Base + i] > 0) {
        ch0Count++;
      }
      if (obs.state[ch1Base + i] > 0) {
        ch1Count++;
      }
    }
    expect(ch0Count).to.eq(0);
    expect(ch1Count).to.be.greaterThan(0);
  });

  it('encodes v3 appended features (track bonus proximity, prompt intent, tag discounts, split adjacency & bonus types)', () => {
    const env = new RlGameEnvironment('test_v3_state_enc', false);
    env.reset(2026, ['V3-Red', 'V3-Blue']);
    const p0 = env.players[0];
    const p1 = env.players[1];
    const game = env.game;

    // 1. Global parameter bonus proximity: temp = -2 -> next step is 0C ocean; oxy = 7 -> next step is 8% temp
    setTemperature(game, -2);
    setOxygenLevel(game, 7);

    // 2. Tag-specific card discounts: SpaceStation (Space: 2) + EarthOffice (Earth: 3)
    p0.tableau.push(new SpaceStation(), new EarthOffice());

    // 3. Prompt intent: SelectCard with "Buy" title
    p0.setWaitingFor(new SelectCard('Select cards to buy', 'Buy', [new SpaceStation()], {min: 0, max: 1}));

    // 4. Split board adjacency: place self city, self greenery, opp greenery on known Tharsis spaces
    const landSpaces = game.board.getAvailableSpacesOnLand(p0);
    const centerSpace = landSpaces.find((s) => game.board.getAdjacentSpaces(s).length >= 3)!;
    const adj = game.board.getAdjacentSpaces(centerSpace);
    game.simpleAddTile(p0, adj[0], {tileType: TileType.CITY});
    game.simpleAddTile(p0, adj[1], {tileType: TileType.GREENERY});
    game.simpleAddTile(p1, adj[2], {tileType: TileType.GREENERY});

    const vec = encodeGameState(p0, env.stagings[0]);
    expect(vec.length).to.eq(STATE_DIM);
    expect(vec.every((v) => Number.isFinite(v))).to.be.true;

    // 6a. Track bonus proximity [2417..2421]
    expect(vec[STATE_DIM_V2 + 0]).to.eq(0); // tempNextIsHeatProd
    expect(vec[STATE_DIM_V2 + 1]).to.eq(1); // tempNextIsOcean (-2C)
    expect(vec[STATE_DIM_V2 + 2]).to.eq(1); // oxyNextIsTemp (7%)
    expect(vec[STATE_DIM_V2 + 3]).to.be.closeTo(2 / 30, 1e-5); // tempStepsToOcean
    expect(vec[STATE_DIM_V2 + 4]).to.be.closeTo(1 / 8, 1e-5); // oxyStepsToTemp

    // 6b. Prompt intent [2422..2429] -> SelectCard Buy = 1
    expect(vec[STATE_DIM_V2 + 5]).to.eq(1); // cardPromptBuy
    expect(vec[STATE_DIM_V2 + 6]).to.eq(0); // cardPromptPlay

    // Check OrOptions sub-choice vs main action
    const orPrompt = new OrOptions(new SelectOption('Gain 2 steel'), new SelectOption('Gain 1 titanium'));
    orPrompt.title = 'Select resource to gain';
    p0.setWaitingFor(orPrompt);
    const vecOr = encodeGameState(p0, env.stagings[0]);
    expect(vecOr[STATE_DIM_V2 + 11]).to.eq(0); // orPromptMainAction
    expect(vecOr[STATE_DIM_V2 + 12]).to.eq(1); // orPromptSubChoice

    // 6c. Tag-specific discounts [2430..2439]: RL_DISCOUNT_TAGS = [BUILDING, SPACE, SCIENCE, POWER, EARTH]
    const discBase = STATE_DIM_V2 + 13;
    expect(vec[discBase + 0]).to.eq(0); // self building
    expect(vec[discBase + 1]).to.be.closeTo(2 / 6, 1e-5); // self space (SpaceStation)
    expect(vec[discBase + 4]).to.be.closeTo(3 / 6, 1e-5); // self earth (EarthOffice)

    // 6d. Split adjacency & bonus breakdown [2440..2880]
    const b3Base = STATE_DIM_V2 + 23;
    const centerIdx = game.board.spaces.findIndex((s) => s.id === centerSpace.id);
    expect(vec[b3Base + centerIdx * 7 + 0]).to.be.closeTo(1 / 3, 1e-5); // adjSelfCity
    expect(vec[b3Base + centerIdx * 7 + 1]).to.be.closeTo(1 / 4, 1e-5); // adjSelfGreenery
    expect(vec[b3Base + centerIdx * 7 + 2]).to.be.closeTo(1 / 4, 1e-5); // adjOppGreenery

    // At least some empty spaces have card/plant/steel/titanium bonuses
    let cardBonuses = 0;
    let plantBonuses = 0;
    for (let s = 0; s < 63; s++) {
      if (vec[b3Base + s * 7 + 3] > 0) {
        cardBonuses++;
      }
      if (vec[b3Base + s * 7 + 4] > 0) {
        plantBonuses++;
      }
    }
    expect(cardBonuses).to.be.greaterThan(0);
    expect(plantBonuses).to.be.greaterThan(5);
  });

  it('migrates legacy v2 (2417) PolicyNetwork checkpoints to v3 (2881) with identical outputs', () => {
    const v2Net = new PolicyNetwork(STATE_DIM_V2, 256, ACTION_SPACE_SIZE, 123);
    const v2Serialized = v2Net.serialize();
    expect(v2Serialized.stateDim).to.eq(STATE_DIM_V2);

    const v3Net = new PolicyNetwork(STATE_DIM, 256, ACTION_SPACE_SIZE, 999);
    const loaded = v3Net.loadFromSerialized(v2Serialized, 'legacy_v2.json');
    expect(loaded).to.be.true;

    const env = new RlGameEnvironment('test_v2_to_v3_mig', false);
    const obs = env.reset(77, ['Mig-Red', 'Mig-Blue']);
    const v3State = new Float32Array(obs.state);
    const v2State = v3State.subarray(0, STATE_DIM_V2);

    const v2Res = v2Net.evaluate(v2State, obs.mask, 'greedy');
    const v3Res = v3Net.evaluate(v3State, obs.mask, 'greedy');

    expect(v3Res.actionIndex).to.eq(v2Res.actionIndex);
    expect(v3Res.valueEstimate).to.be.closeTo(v2Res.valueEstimate, 1e-5);
    expect(v3Res.probability).to.be.closeTo(v2Res.probability, 1e-5);
  });
});
