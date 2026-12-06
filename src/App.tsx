import React from 'react';
import { AlertTriangle, CalendarDays, Home as HomeIcon, LogOut, Receipt, Settings as SettingsIcon, ShieldCheck, Users } from 'lucide-react';
import { AppProvider, useApp, type View } from './lib/app';
import { AuthGate, useAuth } from './lib/auth';
import { EntryModal } from './components/EntryModal';
import { Home } from './views/Home';
import { Entries } from './views/Entries';
import { Members } from './views/Members';
import { Fines } from './views/Fines';
import { Expenses } from './views/Expenses';
import { Settings } from './views/Settings';
import { Admin } from './views/Admin';
import { orgDisplay } from './lib/brand';
import logo from './assets/logo.jpg';

const NAV: { view: View; key: string; icon: React.ReactNode; admin?: boolean }[] = [
  { view: 'home', key: 'nav.home', icon: <HomeIcon size={18} /> },
  { view: 'entries', key: 'nav.entries', icon: <CalendarDays size={18} /> },
  { view: 'members', key: 'nav.members', icon: <Users size={18} /> },
  { view: 'fines', key: 'nav.fines', icon: <AlertTriangle size={18} /> },
  { view: 'expenses', key: 'nav.expenses', icon: <Receipt size={18} /> },
  { view: 'admin', key: 'nav.admin', icon: <ShieldCheck size={18} />, admin: true },
  { view: 'settings', key: 'nav.settings', icon: <SettingsIcon size={18} /> },
];

function Shell() {
  const { snap, t, f, view, go, entryForm, api, act, adopt } = useApp();
  const { user, remainingMs, signOut } = useAuth();
  const mins = Math.max(0, Math.ceil(remainingMs / 60_000));
  const left = f.digits(t('auth.left', { h: Math.floor(mins / 60), m: mins % 60 }));
  const setLang = async (language: 'bn' | 'en') => {
    if (language === snap.settings.language) return;
    const next = await act(api.saveSettings({ ...snap.settings, language }));
    if (next) adopt(next);
  };

  return (
    <div className="flex h-full">
      <aside className="no-print w-[236px] shrink-0 bg-side text-side-text flex flex-col overflow-y-auto">
        <div className="px-5 pt-6 pb-5 flex flex-col items-center text-center">
          <div className="w-20 h-20 rounded-2xl bg-white p-1.5 shadow"><img src={logo} alt="" className="w-full h-full object-contain" /></div>
          <div className="mt-3 text-[14px] font-black text-white leading-snug">{orgDisplay(snap.settings.orgName, t)}</div>
          <div className="mt-1.5 text-[10px] leading-snug opacity-70">{t('brand.motto')}</div>
        </div>
        <nav className="px-3 flex-1 space-y-1">
          {NAV.filter(n => !n.admin || user.role === 'admin').map(n => (
            <button key={n.view} onClick={() => go(n.view)} aria-current={view === n.view ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-bold text-left transition-colors ${view === n.view ? 'bg-side-gold text-side' : 'hover:bg-side-hover hover:text-white'}`}>
              {n.icon}{t(n.key)}
            </button>
          ))}
        </nav>
        <div className="p-4 space-y-3">
          <div className="rounded-lg bg-side-hover/60 px-3 py-2.5">
            <div className="text-[13px] font-bold text-white truncate" data-testid="who">{user.name}</div>
            <div className="text-[11px] opacity-80">{t('auth.role.' + user.role)} · {t('auth.auto_out', { time: left })}</div>
            <button onClick={() => void signOut()} className="mt-2 w-full flex items-center justify-center gap-2 rounded-lg border border-side-hover py-1.5 text-[12px] font-bold hover:bg-side-hover hover:text-white"><LogOut size={14} />{t('auth.signout')}</button>
          </div>
          <div className="flex rounded-lg overflow-hidden border border-side-hover text-[12px] font-bold" role="group" aria-label="Language">
            {(['bn', 'en'] as const).map(l => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={snap.settings.language === l}
                className={`flex-1 py-1.5 ${snap.settings.language === l ? 'bg-side-hover text-white' : 'hover:text-white'}`}>{l === 'bn' ? 'বাংলা' : 'English'}</button>
            ))}
          </div>
          <div className="text-center text-[11px] opacity-70">{t('app.name')} · v{snap.version}</div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto bg-page">
        {view === 'home' && <Home />}
        {view === 'entries' && <Entries />}
        {view === 'members' && <Members />}
        {view === 'fines' && <Fines />}
        {view === 'expenses' && <Expenses />}
        {view === 'admin' && user.role === 'admin' && <Admin />}
        {view === 'settings' && <Settings />}
      </main>

      {entryForm.open && <EntryModal opts={entryForm.open} onClose={entryForm.hide} />}
    </div>
  );
}

export function App() {
  return <AuthGate><AppProvider>{() => <Shell />}</AppProvider></AuthGate>;
}
