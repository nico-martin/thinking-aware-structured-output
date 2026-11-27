import { Droplet, Zap } from 'lucide-react';
import type { CloudState } from './sceneTypes';

export default function CloudOverlay({ cloud }: { cloud: CloudState }) {
  const rain = (cloud.winner && cloud.winner !== cloud.side) || cloud.mood === 'nervous' || cloud.mood === 'panicking';
  return <div key={cloud.gust} className={`cloud-overlay ${cloud.side} ${cloud.gust ? 'gust' : ''}`}>
    {cloud.mood === 'smug' && <span className="rainbow" />}
    {(cloud.winner === cloud.side || cloud.mood === 'confident') && <span className="weather-sun">✹</span>}
    {rain && <span className="weather-rain">╱ ╱ ╱</span>}
    {cloud.mood === 'panicking' && <Zap className="weather-zap" size={27} fill="#ffe786" />}
    {cloud.danger && <Droplet className="sweat" size={15} fill="#c8eafe" />}
    {cloud.thinking && <span className="cloud-thinking" aria-label="Thinking"><i /><i /><i /></span>}
    {cloud.busy && !cloud.thinking && <span className="waiting-cloud">z z z <i>♪</i></span>}
  </div>;
}
