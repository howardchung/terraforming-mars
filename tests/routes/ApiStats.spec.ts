import {expect} from 'chai';
import {isExcludedGame} from '../../src/server/routes/ApiStats';

describe('ApiStats', () => {
  describe('isExcludedGame', () => {
    it('excludes games containing a player starting with Heuristic', () => {
      expect(isExcludedGame([{name: 'Howard'}, {name: 'Heuristic-AI'}])).to.be.true;
      expect(isExcludedGame([{name: 'Heuristic-3'}, {name: 'Sam'}])).to.be.true;
    });

    it('excludes games containing a player starting with RL-Agent', () => {
      expect(isExcludedGame([{name: 'Howard'}, {name: 'RL-Agent (PPO)'}])).to.be.true;
      expect(isExcludedGame([{name: 'RL-Agent_v2'}, {name: 'RL-Agent-Beta'}])).to.be.true;
    });

    it('excludes games containing a player starting with MCTS', () => {
      expect(isExcludedGame([{name: 'Howard'}, {name: 'MCTS-Agent (PUCT)'}])).to.be.true;
      expect(isExcludedGame([{name: 'MCTS-Alpha'}, {name: 'MCTS-Beta'}])).to.be.true;
    });

    it('does not exclude games with only regular player names', () => {
      expect(isExcludedGame([{name: 'Howard'}, {name: 'Sam'}, {name: 'Tino'}])).to.be.false;
    });

    it('only matches prefixes', () => {
      expect(isExcludedGame([{name: 'MyHeuristic'}, {name: 'NotMCTS'}, {name: 'ProRL-Agent'}])).to.be.false;
    });
  });
});
