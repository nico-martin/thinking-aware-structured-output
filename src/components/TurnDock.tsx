import { ArrowDown, Check, ChevronDown, Feather, Maximize2, Minimize2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { seatName, sideName } from '../brains';
import type { Seat } from '../brains';
import type { Side } from '../game';
import type { Move } from '../protocol';

interface Props {
  side: Side; brain: Seat; busy: boolean; streaming: boolean; retrying: boolean;
  thought?: { side: Side; brain: Seat; id: number; index: number; text: string };
  move?: Move;
  last?: { side: Side; column: number };
}

export default function TurnDock({ side, brain, busy, streaming, retrying, thought, move, last }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [roomy, setRoomy] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const transcriptID = thought && `${thought.id}-${thought.index}`;
  const previous = useRef<string | undefined>(undefined);
  const following = useRef(true);
  useLayoutEffect(() => {
    const element = transcript.current;
    if (!element) return;
    if (previous.current !== transcriptID) { previous.current = transcriptID; following.current = true; }
    if (following.current) element.scrollTop = element.scrollHeight;
  }, [transcriptID, thought?.text, expanded, roomy]);
  const readingBrain = thought ? seatName(thought.brain) : seatName(brain);
  return <section className={`turn-dock cloud-anchor ${side} ${roomy && expanded ? 'reading-room' : ''}`} aria-label="Live turn commentary">
    <button className="dock-heading" aria-expanded={expanded} aria-controls="dock-content" onClick={() => setExpanded(!expanded)}>
      <span className="dock-mark"><Feather size={17} /></span><span><strong>Inside the cloud</strong><small>{sideName(side)} · {seatName(brain)}</small></span>
      <ChevronDown size={17} className={expanded ? '' : 'collapsed'} />
    </button>
    {expanded && <div id="dock-content" className="dock-content">
      {move ? <div className="move-card">
        <span className="move-token">{move.column}</span><div><strong>{move.warning ? 'Dropping a legal fallback' : `Dropping in column ${move.column}`}</strong><small>{move.warning ? 'The model didn’t return a valid move.' : 'Validated from the model’s JSON'}</small></div><ArrowDown size={19} />
      </div> : last && !busy ? <div className="landed-card"><Check size={14} /> <span>{sideName(last.side)} landed in column {last.column}</span></div> : null}
      {retrying && !move && <p className="dock-note phase-note">The model didn’t return a valid move. Choosing again without thinking.</p>}
      {thought ? <div className="transcript">
        <div className="transcript-label">
          <i className={`dot ${thought.side === 'X' ? 'warm' : 'cool'}`} />
          {readingBrain} · {streaming ? 'Thinking' : 'Thoughts'}
          {streaming && <span className="transcript-dots" aria-hidden="true"><i /><i /><i /></span>}
          <button aria-label={roomy ? 'Shrink transcript' : 'Expand transcript'} title={roomy ? 'Shrink transcript' : 'Expand transcript'} aria-pressed={roomy} onClick={() => setRoomy(!roomy)}>{roomy ? <Minimize2 size={13} /> : <Maximize2 size={13} />}</button>
        </div>
        <div className="transcript-text" tabIndex={0} ref={transcript} onScroll={e => {
          const element = e.currentTarget;
          following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
        }}>{thought.text.trim() || 'Thinking…'}</div>
      </div> : !move && <p className="dock-note">{busy ? 'Reading the current board…' : 'The cloud reads the board and returns its next move.'}</p>}
    </div>}
  </section>;
}
