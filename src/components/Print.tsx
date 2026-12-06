import React from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { useApp } from '../lib/app';
import { toCsv } from '../lib/format';
import { orgDisplay } from '../lib/brand';
import logo from '../assets/logo.jpg';

/** Only visible on paper / PDF: logo, organisation name, the title and the date it was prepared. */
export function PrintHeader({ title }: { title: string }) {
  const { snap, t, f, today } = useApp();
  return (
    <div className="print-only mb-4">
      <div className="flex items-center gap-4 border-b-2 border-slate-900 pb-2">
        <img src={logo} alt="" className="h-16 w-16 object-contain" />
        <div>
          <div className="text-[22px] font-black leading-tight">{orgDisplay(snap.settings.orgName, t)}</div>
          <div className="text-[13px] font-bold mt-0.5">{title}</div>
        </div>
      </div>
      <div className="text-[11px] text-right mt-1 text-slate-600">{t('print.prepared', { date: f.date(today) })}</div>
    </div>
  );
}

/** Signature lines at the foot of a printed sheet, as on the society's own documents. */
export function PrintSignatures() {
  const { t } = useApp();
  return (
    <div className="print-only mt-16">
      <div className="grid grid-cols-3 gap-10 text-center text-[12px] font-bold">
        {['sign.president', 'sign.secretary', 'sign.treasurer'].map(k => (
          <div key={k}><div className="border-t border-slate-700 pt-1">{t(k)}</div></div>
        ))}
      </div>
      <div className="mt-12 border-t border-slate-400 pt-2 text-center text-[11px] font-bold text-slate-700">{t('brand.motto')}</div>
    </div>
  );
}

/** Print, save as PDF, and export to Excel (CSV) for whatever sheet is on screen. */
export function ExportBar({ fileName, rows }: { fileName: string; rows: () => (string | number)[][] }) {
  const { t, api, act, toast } = useApp();
  const done = (r: { saved: boolean } | null) => { if (r?.saved) toast(t('common.exported')); };
  return (
    <div className="no-print flex gap-2">
      <button className="btn" onClick={() => void act(api.print())}><Printer size={15} />{t('common.print')}</button>
      <button className="btn" onClick={async () => done(await act(api.savePdf(fileName + '.pdf')))}><FileDown size={15} />{t('common.pdf')}</button>
      <button className="btn" onClick={async () => done(await act(api.saveCsv(fileName + '.csv', toCsv(rows()))))}><FileSpreadsheet size={15} />{t('common.csv')}</button>
    </div>
  );
}
