import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Palette, Sun, Moon, Globe, Check, RotateCcw, Pipette, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CUSTOM_ID, DEFAULT_THEME, PRESETS, baseOf, buildRamp, contrastOnWhite, getTheme, hexToRgb, rgbToHex, setTheme, subscribeTheme, themeVars } from '../../theme/themes';

const useTheme = () => useSyncExternalStore(subscribeTheme, getTheme, getTheme);
const rgbVar = (name: string) => `rgb(var(${name}))`;

/** A small picture of the app in day or night mode, painted with the CURRENT theme variables (so it follows every change at once). */
const MiniApp: React.FC<{ night: boolean; label: string }> = ({ night, label }) => {
  const c = night
    ? { page: rgbVar('--nt-0b1317'), side: rgbVar('--nt-101b21'), card: rgbVar('--nt-142026'), line: rgbVar('--nt-22353f'), text: '#e6edf2', muted: '#8aa0ad', btn: 'var(--bf-green-night)', accent: rgbVar('--ac-400'), pillText: 'var(--nav-night-text)', pill: '#ffffff', bar: rgbVar('--nt-243d48') }
    : { page: rgbVar('--day-bg'), side: '#ffffff', card: '#ffffff', line: 'var(--day-line, #dbe5e0)', text: '#0f172a', muted: '#64748b', btn: 'var(--bf-green)', accent: rgbVar('--ac-700'), pillText: '#fff', pill: 'linear-gradient(135deg, var(--nav-from), var(--nav-to))', bar: 'var(--tbl-head)' };
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">{night ? <Moon size={12} /> : <Sun size={12} />}{label}</div>
      <div className="rounded-xl overflow-hidden border select-none pointer-events-none transition-colors" style={{ background: c.page, borderColor: c.line }} aria-hidden>
        <div className="flex h-[132px]">
          <div className="w-[52px] shrink-0 p-2 space-y-1.5 border-r" style={{ background: c.side, borderColor: c.line }}>
            <div className="h-4 w-4 rounded-md mx-auto mb-2" style={{ background: c.btn }} />
            <div className="h-4 rounded-md" style={{ background: c.pill }}><div className="h-1 w-5 rounded mt-[6px] ml-1.5" style={{ background: c.pillText, opacity: .9 }} /></div>
            <div className="h-1.5 w-7 rounded" style={{ background: c.bar }} />
            <div className="h-1.5 w-6 rounded" style={{ background: c.bar }} />
            <div className="h-1.5 w-7 rounded" style={{ background: c.bar }} />
          </div>
          <div className="flex-1 p-2.5 space-y-2 min-w-0">
            <div className="flex items-center justify-between">
              <div className="h-2 w-16 rounded" style={{ background: c.text, opacity: .85 }} />
              <div className="h-4 w-12 rounded-md" style={{ background: c.btn }} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {[0, 1].map(i => (
                <div key={i} className="rounded-lg border p-1.5" style={{ background: c.card, borderColor: c.line }}>
                  <div className="h-1 w-8 rounded" style={{ background: c.muted, opacity: .7 }} />
                  <div className="h-2 w-10 rounded mt-1.5" style={{ background: c.accent }} />
                </div>
              ))}
            </div>
            <div className="rounded-lg border overflow-hidden" style={{ background: c.card, borderColor: c.line }}>
              <div className="h-2.5" style={{ background: c.bar }} />
              {[0, 1].map(i => <div key={i} className="flex gap-1.5 px-1.5 py-1"><div className="h-1 w-10 rounded" style={{ background: c.muted, opacity: .6 }} /><div className="h-1 w-5 rounded" style={{ background: c.muted, opacity: .35 }} /></div>)}
            </div>
            <div className="flex gap-1.5"><div className="h-3.5 w-9 rounded-full" style={{ background: c.btn }} /><div className="h-3.5 w-9 rounded-full border" style={{ borderColor: c.line }} /></div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Appearance: day / night, ten colour themes (each with its own matching night version) and a colour of your own. */
export const AppearanceCard: React.FC = () => {
  const { t, isDarkMode, toggleDarkMode, language, toggleLanguage } = useApp();
  const theme = useTheme();
  const bn = language === 'bn';
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const current = baseOf(theme);

  // each swatch is painted from its own theme's numbers, whichever theme is active
  const swatches = useMemo(() => PRESETS.map(p => {
    const v = themeVars(p.base); const r = buildRamp(p.base);
    return { p, from: rgbToHex(r[400]), main: rgbToHex(r[600]), to: rgbToHex(r[800]), day: `rgb(${v['--day-bg']})`, night: `rgb(${v['--nt-142026']})` };
  }), []);

  const customRgb = hexToRgb(theme.custom) || [37, 99, 235];
  const customDarkened = contrastOnWhite(customRgb as [number, number, number]) < 4.5;
  const applyCustom = (hex: string) => { setHexDraft(null); setTheme(CUSTOM_ID, hex); };
  const ramp = useMemo(() => { const r = buildRamp(current); return [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map(k => rgbToHex(r[k])); }, [current]);
  const wantNight = (night: boolean) => { if (night !== isDarkMode) toggleDarkMode(); };
  const modeTile = (night: boolean, label: string, hint: string) => {
    const on = night === isDarkMode;
    return (
      <button type="button" role="radio" aria-checked={on} onClick={() => wantNight(night)}
        className={`group flex items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-3 text-left transition-all duration-200 ${on ? 'border-accent-600 dark:border-accent-500 bg-accent-50/70 dark:bg-accent-950/30 shadow-[0_6px_16px_-10px_rgb(var(--ac-600))]' : 'border-slate-300 dark:border-night-3a5463 hover:border-slate-400 dark:hover:border-slate-500 hover:-translate-y-px'}`}>
        <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-200 ${on ? 'bg-accent-600 text-white' : 'bg-slate-100 dark:bg-night-1a2b34 text-slate-500 dark:text-slate-300'}`}>{night ? <Moon size={17} /> : <Sun size={17} />}</span>
        <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold text-slate-900 dark:text-white">{label}</span><span className="block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span></span>
        <span className={`w-5 h-5 rounded-full flex items-center justify-center transition-all duration-200 ${on ? 'bg-accent-600 text-white scale-100 opacity-100' : 'scale-50 opacity-0'}`}><Check size={12} strokeWidth={3.5} /></span>
      </button>
    );
  };

  return (
    <div className="card-base p-6 text-xs">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-2"><Palette size={16} className="text-brand dark:text-accent-400" /><span>{t('th.title', 'Appearance')}</span></h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">{t('th.desc', 'Pick day or night and a colour theme. Every theme has a matching night version. Saved on this computer only.')}</p>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-5 min-w-0">
          <div>
            <div className="form-label">{t('th.mode', 'Mode')}</div>
            <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {modeTile(false, t('th.day', 'Day'), t('th.day_hint', 'Light and airy'))}
              {modeTile(true, t('th.night', 'Night'), t('th.night_hint', 'Easy on the eyes in the dark'))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between"><div className="form-label !mb-0">{t('th.colour', 'Colour theme')}</div>
              {(theme.id !== DEFAULT_THEME) && <button type="button" onClick={() => setTheme(DEFAULT_THEME)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-accent-700 dark:text-slate-400 dark:hover:text-accent-400 transition-colors"><RotateCcw size={11} />{t('th.reset', 'Back to the original')}</button>}
            </div>
            <div role="radiogroup" aria-label={t('th.colour', 'Colour theme')} className="mt-2 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
              {swatches.map(({ p, from, main, to, day, night }) => {
                const on = theme.id === p.id;
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setTheme(p.id)}
                    className={`theme-swatch group relative rounded-xl border-[1.5px] p-2.5 text-left ${on ? 'border-accent-600 dark:border-accent-500 bg-accent-50/60 dark:bg-accent-950/25' : 'border-slate-300 dark:border-night-3a5463 bg-white dark:bg-night-142026 hover:border-slate-400 dark:hover:border-slate-500'}`}>
                    <span className="block h-9 rounded-lg shadow-inner relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${from} 0%, ${main} 55%, ${to} 100%)` }}>
                      <span className="absolute right-1 bottom-1 flex gap-0.5"><i className="block w-2.5 h-2.5 rounded-full border border-white/70" style={{ background: day }} /><i className="block w-2.5 h-2.5 rounded-full border border-white/40" style={{ background: night }} /></span>
                    </span>
                    <span className="mt-1.5 block text-[12px] font-bold text-slate-800 dark:text-slate-100 truncate">{bn ? p.bn : p.name}</span>
                    <span className={`absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center bg-accent-600 text-white ring-2 ring-white dark:ring-night-142026 transition-all duration-200 ${on ? 'scale-100 opacity-100' : 'scale-0 opacity-0'}`}><Check size={11} strokeWidth={3.5} /></span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`rounded-xl border-[1.5px] p-3.5 transition-colors duration-200 ${theme.id === CUSTOM_ID ? 'border-accent-600 dark:border-accent-500 bg-accent-50/50 dark:bg-accent-950/20' : 'border-slate-300 dark:border-night-3a5463'}`}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-300 dark:border-night-3a5463 shrink-0 cursor-pointer" title={t('th.pick', 'Pick any colour')}>
                <input type="color" value={rgbToHex(customRgb as [number, number, number])} onChange={e => applyCustom(e.target.value)} className="absolute -inset-2 w-14 h-14 cursor-pointer" aria-label={t('th.pick', 'Pick any colour')} />
              </label>
              <div className="min-w-0 flex-1 basis-40">
                <div className="text-[13px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5"><Pipette size={13} />{t('th.custom', 'Your own colour')}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{t('th.custom_hint', 'Any colour works. It is made readable automatically and a night version is matched.')}</div>
              </div>
              <input value={hexDraft ?? theme.custom} onChange={e => { const v = e.target.value; setHexDraft(v); if (/^#[0-9a-f]{6}$/i.test(v)) applyCustom(v); }} onBlur={() => setHexDraft(null)}
                spellCheck={false} maxLength={7} className="form-input !w-[7.5rem] !h-9 font-mono text-[12px] uppercase" aria-label="#RRGGBB" />
            </div>
            {theme.id === CUSTOM_ID && customDarkened && (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5"><Info size={12} />{t('th.darkened', 'That colour is very light for white text, so it was deepened a little.')}</p>
            )}
          </div>

          <button type="button" onClick={toggleLanguage} className="btn btn-outline !h-12 !justify-between !px-4 w-full">
            <span className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200"><Globe size={15} />{t('admin.settings_language', 'Language')}</span>
            <span className="font-bold text-brand dark:text-accent-400">{bn ? 'বাংলা' : 'English'}</span>
          </button>
        </div>

        <div className="lg:col-span-2 min-w-0">
          <div className="form-label">{t('th.preview', 'Preview')}</div>
          <div className="space-y-3">
            <MiniApp night={false} label={t('th.day', 'Day')} />
            <MiniApp night label={t('th.night', 'Night')} />
          </div>
          <div className="mt-3 flex h-3 rounded-full overflow-hidden border border-slate-200 dark:border-night-22353f" aria-hidden>
            {ramp.map((c, i) => <span key={i} className="flex-1 transition-colors duration-300" style={{ background: c }} />)}
          </div>
        </div>
      </div>
    </div>
  );
};
