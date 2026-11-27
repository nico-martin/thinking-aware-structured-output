import { ArrowUpRight, Cloud, Code2, Layers3, ListOrdered, Mouse, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { seatName, sideName } from './brains';
import CloudSettings from './components/CloudSettings';
import FlatScene from './components/FlatScene';
import MovesOverview from './components/MovesOverview';
import TurnDock from './components/TurnDock';
import type { CloudState, SceneProps } from './components/sceneTypes';
import { longestLine, other } from './game';
import type { Side } from './game';
import useCloudFour from './useCloudFour';
import turnSource from './turn.ts?raw';

const SkyScene = lazy(() => import('./components/SkyScene'));
const sides: Side[] = ['X', 'O'];
const code = turnSource.slice(turnSource.indexOf('export async function generate'));

export default function App() {
  const state = useCloudFour();
  const [webgl, setWebgl] = useState(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return !!gl;
    } catch { return false; }
  });
  const detailDialog = useRef<HTMLDialogElement>(null);
  const movesDialog = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const onCloudAnchor = useCallback((side: Side, x: number, y: number) => {
    const style = stageRef.current?.style;
    if (!style) return;
    const name = side.toLowerCase();
    for (const [axis, value] of [['x', x], ['y', y]] as const) {
      const property = `--cloud-${name}-${axis}`;
      const pixel = `${Math.round(value)}px`;
      if (style.getPropertyValue(property) !== pixel) style.setProperty(property, pixel);
    }
  }, []);
  const { game, winner, started, paused, busy, seats, modelsReady, finished } = state;
  const simpleView = state.simple || !webgl;
  const clouds: CloudState[] = sides.map(side => {
    const active = game.side === side;
    const seat = seats[side];
    const model = seat === 'human' ? undefined : state.models[seat];
    return {
      side, active, seat, thinking: active && state.swirl,
      mood: state.moods[side], winner: winner?.side, danger: longestLine(game, other(side)) === 3,
      busy: busy && active, loading: model?.state === 'loading' ? model.progress ?? 0 : undefined, gust: state.gusts[side],
    };
  });
  const scene: SceneProps = {
    game, clouds, winner, reduced: state.reduced, speed: state.speed, legal: state.legal,
    canDrop: state.canDrop, onDrop: state.humanDrop,
    aim: state.placement && { side: state.placement.side, column: state.placement.move.column },
    drop: state.lastDrop, onFallback: () => setWebgl(false), onCloudAnchor,
  };
  const commentarySide = state.seat === 'human' ? other(game.side) : game.side;
  const commentarySeat = seats[commentarySide];
  const currentSide = sideName(game.side);
  const status = winner ? `${sideName(winner.side)} wins!` : finished ? 'It’s a draw!' :
    !modelsReady ? (state.canUseModels ? 'Get both clouds ready to play' : 'Choose Me on both clouds to play') :
      !started ? undefined : paused ? `Paused · ${currentSide} is next` : state.warming ? `Warming up ${seatName(state.seat)}` :
        state.placement ? `Dropping in column ${state.placement.move.column}` :
          busy && state.retrying ? `${currentSide} · Choosing without thinking` :
            state.seat === 'human' ? `${currentSide} · Your turn` : `${currentSide} · ${seatName(state.seat)}’s turn`;

  return <div className="app">
    <header className="site-header">
      <div className="header-inner">
        <a className="wordmark" href="./" aria-label="Cloud Four home"><span className="logo"><Cloud size={23} strokeWidth={2.35} /><i /></span><span>Cloud Four</span></a>
        <span className="header-rule" />
        <span className="version"><span /> Transformers.js v4.4</span>
        <div className="header-actions">
          <button className="outline hud-button" aria-label="Show the code" onClick={() => detailDialog.current?.showModal()}><Code2 size={17} /> <span>Show the code</span></button>
        </div>
      </div>
    </header>
    <main>
      <h1 className="sr-only">Cloud Four</h1>
      <section className="stage" ref={stageRef} aria-label="Game table">
        <div className="sky-sun" /><div className="sky-bank far" /><div className="sky-bank near" />
        <div className="sky-cloud a" /><div className="sky-cloud b" /><div className="sky-cloud c" />
        <div className="stage-top">
          <div className="match-status">
            <div className="match-transport">
              {started ? <button className="primary" onClick={state.newGame}><RotateCcw size={15} /> New game</button>
                : <button className="primary" disabled={!modelsReady} onClick={state.start}><Play size={15} /> Start game</button>}
              {started && !finished && <button className="outline" disabled={paused && !modelsReady} onClick={state.pause}>
                {paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}
              </button>}
            </div>
            {status && <span role="status" className="stage-label"><i className={busy ? 'working' : ''} /> {status}</span>}
            <div className="match-seats">
              {sides.map(side => <span className={`match-seat ${side}`} aria-current={started && !finished && game.side === side ? 'true' : undefined} key={side}>
                <i className={`dot ${side === 'X' ? 'warm' : 'cool'}`} /> <strong>{sideName(side)}</strong><b>{state.score[side]}</b>
              </span>)}
            </div>
          </div>
        </div>
        <div className="sky-scene">
          {simpleView ? <FlatScene {...scene} /> : <Suspense fallback={<FlatScene {...scene} />}><SkyScene {...scene} /></Suspense>}
        </div>
        {sides.map(side => {
          const seat = seats[side];
          return <CloudSettings key={side} side={side} name={sideName(side)} seat={seat}
            model={seat === 'human' ? undefined : state.models[seat]} canUseModels={state.canUseModels}
            downloading={!!state.downloading} thinking={state.thinking[side]} onPick={next => state.pick(side, next)}
            onToggleThinking={() => state.toggleThinking(side)} onDownload={() => { if (seat !== 'human') state.download(seat); }} />;
        })}
        {state.legal && !state.placement && <div className="legal-stamp">✓ Legal moves only</div>}
        {winner && !state.reduced && <div className="confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 39.17) % 100}%`, animationDelay: `${(i % 7) * .12}s`, background: ['#ffe381','#ff997e','#a6a1fc','#67bd9c'][i % 4] }} />)}</div>}
        <div className="stage-bottom">
          <div className="orbit-note">{simpleView ? <><Layers3 size={13} /> Simple view</> : <><Mouse size={13} /> Drag to orbit <span>·</span> Scroll to zoom</>}</div>
        </div>
        <div className="stage-buttons">
          <button title={state.sound ? 'Mute sound' : 'Enable sound'} aria-label={state.sound ? 'Mute sound' : 'Enable sound'} aria-pressed={state.sound} onClick={state.toggleSound}>{state.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
          {webgl && <button title="Simple view" aria-label="Simple view" aria-pressed={simpleView} onClick={() => state.setSimple(!state.simple)}><Layers3 size={16} /></button>}
          <button aria-haspopup="dialog" aria-label="Moves overview" onClick={() => movesDialog.current?.showModal()}>
            <ListOrdered size={16} /> Moves <span className="moves-count" aria-hidden="true">{state.moves.length}</span>
          </button>
        </div>
        {started && modelsReady && commentarySeat !== 'human' && <TurnDock side={commentarySide} brain={commentarySeat}
          busy={busy} streaming={state.swirl} retrying={busy && state.retrying}
          thought={state.thought?.side === commentarySide ? state.thought : undefined}
          move={state.placement?.move} last={state.lastMove} />}
      </section>
      {state.error && <section className="error" role="alert"><strong>Something got cloudy.</strong><p>{state.error}</p>
        {state.gpuError && <div><button onClick={() => state.setSingle(true)} disabled={state.single}>One model at a time</button></div>}
      </section>}
      <footer><span><i /> Illegal moves: <strong>0</strong></span><a href="https://huggingface.co/docs/transformers.js" target="_blank" rel="noreferrer">Transformers.js <ArrowUpRight size={13} /></a></footer>
    </main>
    <dialog ref={detailDialog} className="detail-dialog" aria-labelledby="code-title">
      <div className="detail-card">
        <button className="close" aria-label="Close code" onClick={() => detailDialog.current?.close()}><X size={21} /></button>
        <div className="eyebrow">TRANSFORMERS.JS V4.4</div><h2 id="code-title">The little loop</h2>
        <p>Each turn starts with the current board. The model can preview a column with a tool call, then use the result to choose a move. Response parsing displays its thinking, and the game validates the final JSON before dropping a disc.</p>
        <pre>{code}</pre>
      </div>
    </dialog>
    <MovesOverview dialogRef={movesDialog} moves={state.moves} onClose={() => movesDialog.current?.close()} />
    <div className="sr-only" role="log" aria-live="polite">{state.announcements.map(({ id, text }) => <div key={id}>{text}</div>)}</div>
  </div>;
}
