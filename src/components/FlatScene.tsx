import { useLayoutEffect, useRef, useState } from 'react';
import { COLUMNS } from '../game';
import type { Side } from '../game';
import CloudOverlay from './CloudOverlay';
import type { SceneProps } from './sceneTypes';

export default function FlatScene({ game, clouds, canDrop, onDrop, winner, legal, aim, drop, onCloudAnchor }: SceneProps) {
  const [hover, setHover] = useState<number>();
  const scene = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = scene.current;
    const stage = root?.parentElement;
    if (!root || !stage) return;
    const update = () => {
      const offset = stage.getBoundingClientRect();
      root.querySelectorAll<HTMLElement>('[data-cloud-seat]').forEach(node => {
        const box = node.getBoundingClientRect();
        onCloudAnchor(node.dataset.cloudSeat as Side, box.left + box.width / 2 - offset.left, box.bottom - offset.top);
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, [onCloudAnchor]);
  const col = aim?.column ?? (canDrop ? hover : undefined);
  return <div className="flat-scene" ref={scene}>
    {clouds.map(cloud => <div data-cloud-seat={cloud.side} key={`${cloud.side}-${cloud.gust}`} className={`flat-cloud ${cloud.side} ${cloud.thinking ? 'thinking' : ''} ${cloud.gust ? 'gust' : ''} ${cloud.loading !== undefined ? 'mist' : ''} ${cloud.mood ?? ''}`}>
      <i className="puff one" /><i className="puff two" /><i className="puff three" />
      <span className={`flat-face ${cloud.seat === 'lfm' ? 'glasses' : ''}`}><i /><i /><b /></span>
      {cloud.seat === 'gemma' && <b className="flat-gem">✦</b>}
      <CloudOverlay cloud={cloud} />
    </div>)}
    <div className={`flat-board ${legal ? 'legal' : ''}`} onMouseLeave={() => setHover(undefined)}>
      {COLUMNS.map(column => <button key={column} aria-label={`Drop in column ${column}`} aria-disabled={!canDrop || game.landing(column) === null}
        data-open={game.landing(column) !== null} data-aimed={aim?.column === column} onFocus={() => setHover(column)} onBlur={() => setHover(undefined)}
        onMouseEnter={() => setHover(column)} onClick={() => canDrop && onDrop(column)}><span>{column}</span>
        {col === column && game.landing(column) !== null && <i className={`flat-preview ${aim?.side ?? game.side}`} />}
        {game.grid.map((row, i) => {
          const cell = row[column - 1];
          const isWin = winner?.cells.some(([r, c]) => i + 1 === r && column === c);
          return <span className={`flat-slot ${cell ?? ''} ${isWin ? 'win' : ''} ${drop?.row === i + 1 && drop.column === column ? 'fresh' : ''} ${col === column && game.landing(column) === i + 1 ? `ghost ${aim?.side ?? game.side}` : ''}`}
            key={`${i}-${drop?.row === i + 1 && drop.column === column ? drop.key : ''}`} />;
        })}
      </button>)}
    </div>
    <div className="flat-platform" />
  </div>;
}
