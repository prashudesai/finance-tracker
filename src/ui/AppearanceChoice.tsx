import { TEXT_SIZES, useTheme } from './theme';
import { THEME_CHOICES } from './themes';
import ui from './ui.module.css';

/** Light or dark mode, text size and the colour theme, kept on this device. */
export function AppearanceChoice() {
  const { theme, toggle, palette, setPalette, textSize, setTextSize } = useTheme();
  return (
    <div className={ui.page}>
      <div className={ui.split}>
        <span>
          Mode: <strong>{theme === 'dark' ? 'Dark' : 'Light'}</strong>
        </span>
        <button className={ui.quiet} onClick={toggle} type="button">
          Switch to {theme === 'dark' ? 'light' : 'dark'} mode
        </button>
      </div>
      <div className={ui.labelled}>
        <span id="text-size">Text size</span>
        <div aria-labelledby="text-size" className={ui.segmented} role="group">
          {TEXT_SIZES.map(({ key, label }) => (
            <button
              aria-pressed={textSize === key}
              className={textSize === key ? ui.segmentActive : ui.segment}
              key={key}
              onClick={() => setTextSize(key)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={ui.themeGrid} role="group" aria-label="Color themes">
        {THEME_CHOICES.map(({ key, label, swatches }) => (
          <button
            aria-pressed={palette === key}
            className={ui.themeChoice}
            key={key}
            onClick={() => setPalette(key)}
            type="button"
          >
            <span aria-hidden="true" className={ui.themeSwatches}>
              {swatches.map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </span>
            {label}
          </button>
        ))}
      </div>
      <p className={ui.caption}>Your choices are saved on this device.</p>
    </div>
  );
}
