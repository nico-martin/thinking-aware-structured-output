import type { Brain } from './brains';
import { analyse, Game, winningColumns } from './game';
import type { Side } from './game';
import { createInference } from './inference';
import type { Reply, Request } from './protocol';

interface Options { count?: number; allowDownload?: boolean; single?: boolean; signal?: AbortSignal }
interface Results {
  matchup: string; games: number; wins: Record<Brain, number>; draws: number;
  winRate: Record<Brain, number>; turns: number; blunders: number; blunderRate: number; secondsPerTurn: number; fallbacks: number;
}

/** Dev-only entry point. Uses the production inference engine without scene animation delays. */
export async function benchmark({ count = 10, allowDownload = false, single = false, signal }: Options = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error('Choose a positive game count.');
  if (!navigator.gpu) throw new Error('Run this in a WebGPU browser.');
  let receive: ((reply: Reply) => void) | undefined;
  const inference = createInference(reply => receive?.(reply));
  let id = 0;
  function ask<T extends Reply>(request: Request, accept: (reply: Reply) => reply is T): Promise<T> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const clean = () => {
        receive = undefined;
        signal?.removeEventListener('abort', cancel);
      };
      const cancel = () => { clean(); reject(signal?.reason); };
      receive = data => {
        if (data.type === 'model_error' || data.type === 'turn_error') { clean(); reject(new Error(data.message)); }
        else if (accept(data)) { clean(); resolve(data); }
      };
      signal?.addEventListener('abort', cancel, { once: true });
      inference.dispatch(request);
    });
  }
  try {
    for (const brain of ['lfm', 'gemma'] as const) {
      const cache = await ask({ type: 'check', brain }, (r): r is Extract<Reply, { type: 'cache' }> => r.type === 'cache' && r.brain === brain);
      if (!cache.cached && !allowDownload) throw new Error(`${brain} is not cached. Download it through the game, or explicitly pass allowDownload: true.`);
      await ask({ type: 'load', brain, approved: allowDownload, single }, (r): r is Extract<Reply, { type: 'ready' | 'disposed' }> => r.type === 'ready' && r.brain === brain);
    }
    const summaries: Results[] = [];
    for (const [warm, cool] of [['lfm', 'lfm'], ['lfm', 'gemma'], ['gemma', 'gemma']] as const) {
      const wins = { lfm: 0, gemma: 0 };
      let turns = 0, blunders = 0, opportunities = 0, elapsed = 0, draws = 0, fallbacks = 0;
      for (let i = 0; i < count; i++) {
        const seats: Record<Side, Brain> = i % 2 === 0 ? { X: warm, O: cool } : { X: cool, O: warm };
        const game = new Game();
        let lastMove: number | undefined;
        while (!game.winner() && !game.isDraw()) {
          const side = game.side;
          const threats = analyse(game, side);
          const request = { type: 'next_step', id: ++id, brain: seats[side], side, grid: game.grid, lastMove, thinking: true, single } as const;
          const answer = await ask(request, (r): r is Extract<Reply, { type: 'move' }> => r.type === 'move' && r.id === request.id);
          const { column, warning } = answer.move;
          const canWin = threats.you_can_win_in.length > 0;
          const canBlock = !canWin && threats.opponent_can_win_in.length > 0 && game.openColumns().some(candidate => {
            const trial = game.clone();
            trial.drop(candidate);
            return winningColumns(trial, trial.side).length === 0;
          });
          if (!game.drop(column)) throw new Error(`Worker returned an illegal move: ${column}`);
          if (canBlock || canWin) {
            opportunities++;
            if (canWin ? !threats.you_can_win_in.includes(column) : winningColumns(game, game.side).length > 0) blunders++;
          }
          lastMove = column; elapsed += answer.ms; turns++; if (warning) fallbacks++;
        }
        const winner = game.winner();
        if (winner) wins[seats[winner.side]]++; else draws++;
      }
      const result = { matchup: `${warm} / ${cool}`, games: count, wins, draws, winRate: { lfm: wins.lfm / count, gemma: wins.gemma / count },
        turns, blunders, blunderRate: opportunities ? blunders / opportunities : 0, secondsPerTurn: elapsed / turns / 1000, fallbacks };
      summaries.push(result);
      console.info('Cloud Four benchmark', result);
    }
    return summaries;
  } finally { inference.close(); }
}
