import clsx from 'clsx';
import { Layers, RotateCcw } from 'lucide-react';
import {
  PATTERN_PRESETS,
  PRESET_GROUPS,
  STRAIGHT_PRESET_ID,
  type PatternPreset,
} from '../store/presets';

/**
 * Preset shelf.
 *
 * Straight sits outside the list as its own button, because "get me back to the
 * plain chop" is the one thing you want without hunting through a menu.
 */
export function StraightButton({
  onApply,
  color,
}: {
  onApply: (preset: PatternPreset) => void;
  color: string;
}) {
  const straight = PATTERN_PRESETS.find((p) => p.id === STRAIGHT_PRESET_ID)!;
  return (
    <button
      className="btn"
      title="Rebuild this pattern as the plain 1:1 chop of the loop. Always available, never edited."
      style={{ borderColor: `${color}66`, color }}
      onClick={() => onApply(straight)}
    >
      <RotateCcw size={12} />
      Straight
    </button>
  );
}

/** Preset tiles, grouped. Lives inside a popover so the toolbar stays one row. */
export function PresetMenu({
  onApply,
  mix,
  onMixChange,
}: {
  onApply: (preset: PatternPreset) => void;
  mix: boolean;
  onMixChange: (v: boolean) => void;
}) {
  const rest = PATTERN_PRESETS.filter((p) => p.id !== STRAIGHT_PRESET_ID);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5">
        <button
          className={clsx('btn', mix && 'btn-primary')}
          onClick={() => onMixChange(!mix)}
          title="Stack presets on the pattern you already have instead of starting fresh"
        >
          <Layers size={12} />
          Mix {mix ? 'on' : 'off'}
        </button>
        <span className="text-[10px] leading-tight text-ink-400">
          {mix
            ? 'Presets stack onto what you have — combine as many as you like'
            : 'Each preset rebuilds from a straight chop'}
        </span>
      </div>
      {PRESET_GROUPS.filter((g) => rest.some((p) => p.group === g)).map((group) => (
        <div key={group}>
          <div className="label mb-1">{group}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-1">
            {rest
              .filter((p) => p.group === group)
              .map((preset) => (
                <button
                  key={preset.id}
                  title={preset.description}
                  onClick={() => onApply(preset)}
                  className="rounded-md border border-ink-700 bg-ink-900 px-2 py-1.5 text-left transition-colors hover:border-acid-500 hover:bg-acid-500/10"
                >
                  <div className="truncate text-[11px] font-medium">{preset.name}</div>
                  <div className="truncate text-[9px] leading-tight text-ink-500">
                    {preset.description}
                  </div>
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export const PRESET_COUNT = PATTERN_PRESETS.length - 1;
