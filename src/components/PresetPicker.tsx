import clsx from 'clsx';
import { ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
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
export function PresetPicker({
  onApply,
  color,
}: {
  onApply: (preset: PatternPreset) => void;
  color: string;
}) {
  const [open, setOpen] = useState(false);
  const straight = PATTERN_PRESETS.find((p) => p.id === STRAIGHT_PRESET_ID)!;
  const rest = PATTERN_PRESETS.filter((p) => p.id !== STRAIGHT_PRESET_ID);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          className="btn"
          title="Rebuild this pattern as the plain 1:1 chop of the loop. Always available, never edited."
          style={{ borderColor: `${color}66`, color }}
          onClick={() => onApply(straight)}
        >
          <RotateCcw size={12} />
          Straight
        </button>

        <button className={clsx('btn', open && 'btn-active')} onClick={() => setOpen((v) => !v)}>
          <Sparkles size={12} />
          Presets
          <span className="mono text-[9px] text-ink-400">{rest.length}</span>
          <ChevronDown size={12} className={clsx('transition-transform', open && 'rotate-180')} />
        </button>

        <span className="text-[10px] text-ink-500">
          Presets rebuild the pattern from straight — stack the transforms on top
        </span>
      </div>

      {open && (
        <div className="rise space-y-2 rounded-lg border border-ink-700 bg-ink-850 p-2">
          {PRESET_GROUPS.filter((g) => rest.some((p) => p.group === g)).map((group) => (
            <div key={group}>
              <div className="label mb-1">{group}</div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1">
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
      )}
    </div>
  );
}
