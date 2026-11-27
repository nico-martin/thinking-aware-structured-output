import { ArrowDownToLine, ChevronDown, Feather } from 'lucide-react';
import { BRAINS } from '../brains';
import type { ModelStatus, Seat } from '../brains';
import type { Side } from '../game';

interface CloudSettingsProps {
  side: Side;
  name: string;
  seat: Seat;
  model?: ModelStatus;
  canUseModels: boolean;
  downloading: boolean;
  thinking: boolean;
  onPick: (seat: Seat) => void;
  onToggleThinking: () => void;
  onDownload: () => void;
}

const formatBytes = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${Math.ceil(n / 1e6)} MB`;

export default function CloudSettings({ side, name, seat, model, canUseModels, downloading, thinking, onPick, onToggleThinking, onDownload }: CloudSettingsProps) {
  const modelName = seat === 'human' ? undefined : BRAINS[seat].name;
  const progress = model?.state === 'loading' ? model.progress : undefined;
  return <div className={`cloud-settings cloud-anchor ${side}`} role="group" aria-label={`${name} settings`}>
    <div className="cloud-settings-row">
      <label>
        <span className="sr-only">{name} player</span>
        <select value={seat} onChange={event => onPick(event.target.value as Seat)}>
          <option value="human">Me</option>
          <option value="gemma">{BRAINS.gemma.name}</option>
          <option value="lfm">{BRAINS.lfm.name}</option>
        </select>
        <ChevronDown size={13} aria-hidden="true" />
      </label>
      {modelName && canUseModels && <button className="cloud-thinking-toggle" aria-label={`${name} thinking`}
        title={`Thinking ${thinking ? 'on' : 'off'}`} aria-pressed={thinking} onClick={onToggleThinking}><Feather size={14} /></button>}
    </div>
    {modelName && (!canUseModels ? <span className="cloud-model-status">Needs WebGPU</span> :
      model?.state === 'missing' ? <button className="primary cloud-download" aria-label={`Download ${modelName} for ${name}`} disabled={downloading} onClick={onDownload}>
        <ArrowDownToLine size={13} /> Download{model.bytes ? ` · ${formatBytes(model.bytes)}` : ''}
      </button> : model?.state === 'loading' ? <div className="cloud-model-status">
        <progress aria-label={`${name}: downloading ${modelName}`} max={100} value={progress} />
        <span role="status">{progress === undefined ? 'Preparing…' : progress >= 100 ? 'Warming up…' : `${Math.floor(progress)}% downloaded`}</span>
      </div> : model?.state !== 'ready' && <span className="cloud-model-status" role="status">Checking cache…</span>)}
  </div>;
}
