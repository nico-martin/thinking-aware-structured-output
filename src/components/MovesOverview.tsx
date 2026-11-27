import { X } from 'lucide-react';
import type { Ref } from 'react';
import { seatName, sideName } from '../brains';
import type { Brain } from '../brains';
import type { PlayedMove } from '../moveTrace';
import type { GenerationUsage } from '../protocol';

interface MovesOverviewProps {
  dialogRef: Ref<HTMLDialogElement>;
  moves: PlayedMove[];
  onClose: () => void;
}

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function modelTotals(moves: PlayedMove[]) {
  const totals = new Map<Brain, GenerationUsage>();
  for (const move of moves) {
    if (move.brain === 'human') continue;
    for (const { usage } of move.attempts) {
      if (!usage) continue;
      const total = totals.get(move.brain) ?? { tokens: 0, ms: 0 };
      totals.set(move.brain, { tokens: total.tokens + usage.tokens, ms: total.ms + usage.ms });
    }
  }
  return [...totals];
}

function MoveSummary({ move, number }: { move: PlayedMove; number: number }) {
  return <>
    <span className="move-number">{number}.</span>
    <i className={`dot ${move.side === 'X' ? 'warm' : 'cool'}`} aria-hidden="true" />
    <span className="move-player"><strong>{sideName(move.side)}</strong> · {move.brain === 'human' ? 'Human' : seatName(move.brain)}</span>
    <span className="move-column">Column {move.column}</span>
  </>;
}

export default function MovesOverview({ dialogRef, moves, onClose }: MovesOverviewProps) {
  const totals = modelTotals(moves);
  return <dialog ref={dialogRef} className="moves-dialog" aria-labelledby="moves-title">
    <div className="moves-header">
      <h2 id="moves-title">Moves overview</h2>
      <p>Every move in this game. Open a model’s move to see what it thought and returned.</p>
      {totals.length > 0 && <ul className="moves-model-stats" aria-label="Model token totals for recorded moves, including retries">
        {totals.map(([brain, { tokens, ms }]) => <li key={brain}>
          <strong>{numberFormat.format(tokens)} {tokens === 1 ? 'token' : 'tokens'}</strong> by {seatName(brain)}
          {ms > 0 && <> ({numberFormat.format(tokens * 1_000 / ms)} tok/s)</>}
        </li>)}
      </ul>}
      <button className="close" aria-label="Close moves overview" onClick={onClose}><X size={21} /></button>
    </div>
    <div className="moves-body">
      {moves.length === 0 ? <p className="moves-empty">No moves yet. Moves appear here as discs land.</p> :
        <ol className="moves-list">
          {moves.map((move, index) => <li key={index}>
            {move.brain === 'human' ? <div className="move-summary human"><MoveSummary move={move} number={index + 1} /></div> :
              <details className="move-trace">
                <summary className="move-summary"><MoveSummary move={move} number={index + 1} /></summary>
                <div className="move-trace-body">
                  <p className="move-result">Played column <strong>{move.column}</strong> · Mood: <strong>{move.mood}</strong></p>
                  {move.warning && <p className="move-warning">{move.warning}</p>}
                  {move.attempts.length === 0 && <p>No model trace was recorded.</p>}
                  {move.attempts.map((attempt, attemptIndex) => <section className="trace-attempt" key={attemptIndex}>
                    <h3>{attemptIndex === 0 ? 'First attempt' : move.attempts[attemptIndex - 1].tools.length ? 'After tool results' : 'Retry'} · Thinking {attempt.thinking ? 'on' : 'off'}</h3>
                    <h4>Thinking trace</h4>
                    {attempt.reasoning.trim() ? <p className="trace-reasoning">{attempt.reasoning.trim()}</p> :
                      <p className="trace-empty">{attempt.thinking ? 'No thinking text returned.' : 'Thinking was off for this attempt.'}</p>}
                    <h4>Returned content</h4>
                    {attempt.content.trim() ? <pre>{attempt.content}</pre> : <p className="trace-empty">No content returned.</p>}
                    {attempt.parseError && <details className="trace-raw">
                      <summary>Model output could not be parsed</summary>
                      <pre>{attempt.parseError}</pre>
                    </details>}
                    {attempt.tools.map((tool, index) => <details className="trace-raw" key={index}>
                      <summary>Tool result · {tool.name}</summary>
                      <pre>{JSON.stringify(tool.args)}{'\n'}{tool.content}</pre>
                    </details>)}
                    {attempt.raw && <details className="trace-raw">
                      <summary>Raw model output</summary>
                      <pre>{attempt.raw}</pre>
                    </details>}
                  </section>)}
                </div>
              </details>}
          </li>)}
        </ol>}
    </div>
  </dialog>;
}
