import {
  Download,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  Keyboard,
  Play,
  Redo2,
  Save,
  Square,
  Undo2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { engine } from '../audio/engine';
import { loopLength } from '../audio/sequencer';
import { downloadBlob, safeName } from '../audio/wav';
import { TapTempo } from '../lib/audition';
import { useBeat } from '../lib/hooks';
import { createProject } from '../store/defaults';
import { deserializeProject, serializeProject } from '../store/persist';
import { clearSession } from '../store/session';
import { useStore, type View } from '../store/useStore';
import { Logo } from './Logo';
import { Meter } from './ui/Meter';
import { NumberField, Segmented } from './ui/Controls';

const VIEWS: { value: View; label: string }[] = [
  { value: 'chop', label: 'Chop' },
  { value: 'sequence', label: 'Sequence' },
  { value: 'song', label: 'Song' },
  { value: 'mix', label: 'Mix' },
];

export function TopBar({
  onExport,
  onShortcuts,
  onTour,
}: {
  onExport: () => void;
  onShortcuts: () => void;
  onTour: () => void;
}) {
  const project = useStore((s) => s.project);
  const view = useStore((s) => s.view);
  const playMode = useStore((s) => s.playMode);
  const playing = useStore((s) => s.playing);
  const store = useStore();
  const beat = useBeat();
  const tap = useRef(new TapTempo());
  const fileRef = useRef<HTMLInputElement>(null);
  const [tapHint, setTapHint] = useState<number | null>(null);

  const bpb = project.beatsPerBar;
  const loop = loopLength(project, playMode);
  const bar = Math.floor(beat / bpb) + 1;
  const beatInBar = Math.floor(beat % bpb) + 1;
  const tick = Math.floor(((beat % 1) * 96) / 1);

  const save = async () => {
    const blob = await serializeProject(project);
    downloadBlob(blob, `${safeName(project.name)}.chop`);
    store.notify('Project saved');
  };

  return (
    <header className="flex items-center gap-3 border-b border-ink-700 bg-ink-900 px-3 py-2">
      <div className="flex items-center gap-2">
        <Logo size={22} />
        <input
          className="display w-28 bg-transparent text-base outline-none"
          value={project.name}
          onChange={(e) => store.set((p) => void (p.name = e.target.value), false)}
        />
      </div>

      <div className="flex items-center gap-1" data-tour="transport">
        <button
          className={`btn ${playing ? 'btn-active breathe' : 'btn-primary'}`}
          onClick={() => {
            if (playing) {
              engine.stop();
              store.setUi({ playing: false });
            } else {
              void engine.start(project, playMode, 0);
              store.setUi({ playing: true });
            }
          }}
          title="Play / stop (space)"
        >
          {playing ? <Square size={13} /> : <Play size={13} />}
          {playing ? 'Stop' : 'Play'}
        </button>

        <Segmented
          value={playMode}
          onChange={(m) => {
            store.setUi({ playMode: m });
            if (playing) void engine.start(project, m, 0);
          }}
          options={[
            { value: 'pattern', label: 'Pattern' },
            { value: 'song', label: 'Song' },
          ]}
        />
      </div>

      <div className="mono flex items-baseline gap-1 rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1 text-sm tabular-nums">
        <span className="text-volt-400">{String(bar).padStart(2, '0')}</span>
        <span className="text-ink-600">.</span>
        <span>{beatInBar}</span>
        <span className="text-ink-600">.</span>
        <span className="text-ink-400 text-xs">{String(tick).padStart(2, '0')}</span>
        <span className="ml-1.5 text-[9px] text-ink-500">{loop.toFixed(0)}b loop</span>
      </div>

      <div className="flex items-end gap-1">
        <label className="flex flex-col gap-0.5">
          <span className="label leading-none">Project BPM</span>
          <NumberField
            value={project.bpm}
            min={20}
            max={400}
            step={0.5}
            width="w-20"
            onChange={(v) => store.set((p) => void (p.bpm = Math.max(20, Math.min(400, v))))}
          />
        </label>
        <button
          className="btn"
          title="Tap four or more times to set the tempo"
          onClick={() => {
            const bpm = tap.current.tap();
            setTapHint(bpm);
            if (bpm) store.set((p) => void (p.bpm = bpm), false);
          }}
        >
          Tap{tapHint ? ` ${tapHint.toFixed(0)}` : ''}
        </button>
        <label className="flex flex-col gap-0.5">
          <span className="label leading-none">Swing</span>
          <input
            type="range"
            className="w-20"
            min={0}
            max={0.75}
            step={0.01}
            value={project.swing}
            onChange={(e) => store.set((p) => void (p.swing = parseFloat(e.target.value)), false)}
          />
        </label>
      </div>

      <Segmented value={view} onChange={(v) => store.setUi({ view: v })} options={VIEWS} />

      <div className="ml-auto flex items-center gap-1">
        <Meter analyser={engine.masterAnalyser()} className="h-4 w-24 rounded-sm" />
        <button className="btn btn-icon" title="Undo (⌘Z)" onClick={() => store.undo()}>
          <Undo2 size={13} />
        </button>
        <button className="btn btn-icon" title="Redo (⇧⌘Z)" onClick={() => store.redo()}>
          <Redo2 size={13} />
        </button>
        <button className="btn btn-icon wiggle" title="Take the tour" onClick={onTour}>
          <GraduationCap size={13} />
        </button>
        <button className="btn btn-icon" title="Keyboard shortcuts" onClick={onShortcuts}>
          <Keyboard size={13} />
        </button>
        <button
          className="btn btn-icon"
          title="New project — clears the saved session"
          onClick={() => {
            if (!confirm('Start a new project? The current one will be cleared.')) return;
            engine.stop();
            void clearSession();
            store.loadProject(createProject());
            store.setUi({ view: 'chop', selectedTrackId: null, selectedSourceId: null, selectedSteps: [] });
            store.notify('New project');
          }}
        >
          <FilePlus2 size={13} />
        </button>
        <button className="btn" title="Open a .chop project" onClick={() => fileRef.current?.click()}>
          <FolderOpen size={13} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".chop,.wavchop,application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              store.loadProject(await deserializeProject(file));
              store.notify('Project loaded');
            } catch (err) {
              store.notify(`Could not open: ${(err as Error).message}`);
            }
          }}
        />
        <button className="btn" title="Save project" onClick={() => void save()}>
          <Save size={13} />
        </button>
        <button className="btn btn-primary" data-tour="export" onClick={onExport}>
          <Download size={13} />
          Export
        </button>
      </div>
    </header>
  );
}
