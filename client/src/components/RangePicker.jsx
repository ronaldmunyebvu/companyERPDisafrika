import { matchesPreset, presetRange, RANGE_PRESETS } from '../format.js';

export default function RangePicker({ range, onChange }) {
  function set(key) {
    onChange(presetRange(key));
  }

  return (
    <div className="range-picker">
      <div className="segmented" role="group" aria-label="Date range presets">
        {RANGE_PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            className={matchesPreset(range, preset.key) ? 'active' : ''}
            onClick={() => set(preset.key)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="range-custom">
        <label className="range-field">
          <span>From</span>
          <input
            type="date"
            value={range.from}
            max={range.to}
            onChange={(event) => onChange({ ...range, from: event.target.value })}
          />
        </label>
        <span className="range-sep">to</span>
        <label className="range-field">
          <span>To</span>
          <input
            type="date"
            value={range.to}
            min={range.from}
            onChange={(event) => onChange({ ...range, to: event.target.value })}
          />
        </label>
      </div>
    </div>
  );
}
