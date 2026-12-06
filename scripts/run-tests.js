/**
 * Tests for the accounting rules and the data store. Run with `npm test`.
 * Several expected values come straight from the Swapno Bilash deposit sheets and member ID ledger.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bfb-test-'));
esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: { accounting: 'shared/accounting.ts', store: 'electron/store.ts', format: 'src/lib/format.ts' },
  outdir: out, bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'warning',
});
const A = require(path.join(out, 'accounting.js'));
const S = require(path.join(out, 'store.js'));
const F = require(path.join(out, 'format.js'));

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failures.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message || e)); }
}
const code = fn => { try { fn(); } catch (e) { return e.code || e.message; } return null; };

// ---------------------------------------------------------------- dates & the 15th rule
console.log('Dates and the due-day rule');
test('due date is the 15th, and a due day of 31 means the last day of a short month', () => {
  assert.equal(A.dueDateOf('2025-11', 15), '2025-11-15');
  assert.equal(A.dueDateOf('2026-02', 31), '2026-02-28');
  assert.equal(A.dueDateOf('2028-02', 31), '2028-02-29');
});
test('paying ON the 15th is on time, the 16th is late', () => {
  assert.equal(A.isLate('2025-11-15', '2025-11', 15), false);   // paid on 15/11/2025 for November 2025, Tk 2,000 (from the sheet)
  assert.equal(A.isLate('2025-11-16', '2025-11', 15), true);
});
test('early payment in the previous month is not late (sheets list 29/09/2025 on the October sheet)', () => {
  assert.equal(A.isLate('2025-09-29', '2025-10', 15), false);
});
test('late payments from the real sheets get a Tk 100 fine, on-time ones none', () => {
  const s = { dueDay: 15, lateFine: 100 };
  assert.equal(A.suggestFine('2025-12-02', '2025-11', s), 100);   // paid 02/12/2025 for November 2025, Tk 2,100 (from the sheet)
  assert.equal(A.suggestFine('2026-04-15', '2026-03', s), 100);   // a late March 2026 payment (paid in April)
  assert.equal(A.suggestFine('2026-06-13', '2026-04', s), 100);   // very late is still one flat Tk 100 on the sheets
  assert.equal(A.suggestFine('2025-11-11', '2025-11', s), 0);     // paid 11/11/2025 for November 2025
  assert.equal(A.suggestFine('', '2025-11', s), 0);
});
test('month arithmetic', () => {
  assert.equal(A.addMonths('2025-12', 1), '2026-01');
  assert.equal(A.addMonths('2026-01', -1), '2025-12');
  assert.equal(A.addMonths('2026-01', -13), '2024-12');
  assert.deepEqual(A.monthsBetween('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(A.monthsBetween('2026-02', '2026-01'), []);
});
test('date and month validation', () => {
  assert.equal(A.isValidDate('2026-02-29'), false);
  assert.equal(A.isValidDate('2028-02-29'), true);
  assert.equal(A.isValidDate('2026-13-01'), false);
  assert.equal(A.isValidDate('26-01-01'), false);
  assert.equal(A.isValidMonth('2026-00'), false);
  assert.equal(A.isValidMonth('2026-12'), true);
});

// ---------------------------------------------------------------- totals, sheet, ledger
console.log('Totals, monthly sheet and member ledger');
const mk = (id, memberId, month, date, amount, fine = 0) => ({ id, memberId, month, date, amount, fine, method: 'Dutch-Bangla Bank', note: '', createdAt: '' });
const member = (id, no, name, joined = '2025-10', active = true) => ({ id, no, name, mobile: '', occupation: '', joined, monthly: 2000, active, createdAt: '' });

test('November 2025 sheet from the document totals Tk 84,100', () => {
  // rows 1-28 paid 2,000 (row 18 paid 2,100 late); the member in rows 29-30 made one deposit of 4,000; rows 31-36 paid 4,000 each
  const entries = [];
  let id = 1;
  for (let no = 1; no <= 28; no++) entries.push(mk(id++, no, '2025-11', '2025-11-10', no === 18 ? 2100 : 2000, no === 18 ? 100 : 0));
  entries.push(mk(id++, 29, '2025-11', '2025-11-14', 4000));
  for (let no = 31; no <= 36; no++) entries.push(mk(id++, no, '2025-11', '2025-11-10', 4000));
  assert.equal(A.monthCollection(entries, '2025-11'), 84100);
  assert.equal(A.sumFine(entries.filter(e => e.month === '2025-11')), 100);
});
test('total collection adds every month, this-month collection only that month', () => {
  const entries = [mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 1, '2025-11', '2025-11-11', 2000), mk(3, 2, '2025-11', '2025-11-12', 2100, 100)];
  assert.equal(A.totalCollection(entries), 6100);
  assert.equal(A.monthCollection(entries, '2025-10'), 2000);
  assert.equal(A.monthCollection(entries, '2025-11'), 4100);
  assert.equal(A.monthCollection(entries, '2026-01'), 0);
  assert.equal(A.totalCollection([]), 0);
});
test("member No. 1's ID ledger runs 2,000 → 4,000 → 8,000 → 10,000 → 12,315", () => {
  const entries = [
    mk(5, 1, '2026-02', '2026-02-14', 2000), mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 1, '2025-11', '2025-11-11', 2000),
    mk(4, 1, '2026-01', '2026-01-10', 4000), mk(6, 1, '2026-03', '2026-03-10', 2315), mk(9, 2, '2026-03', '2026-03-10', 99999),
  ];
  const rows = A.ledgerOf(entries, 1);
  assert.deepEqual(rows.map(r => r.running), [2000, 4000, 8000, 10000, 12315]);
  assert.deepEqual(rows.map(r => r.entry.month), ['2025-10', '2025-11', '2026-01', '2026-02', '2026-03']);
});
test('depositor numbers follow the order the money came in; ties keep entry order', () => {
  const e = [mk(1, 1, '2025-10', '2025-09-29', 2000), mk(2, 2, '2025-10', '2025-09-29', 2000), mk(3, 3, '2025-10', '2025-09-30', 2000), mk(4, 4, '2025-10', '2025-09-28', 2000)];
  const n = A.depositNumbers(e);
  assert.deepEqual([4, 1, 2, 3].map(i => n.get(i)), [1, 2, 3, 4]);
});
test('monthly sheet lists active members, hides inactive and not-yet-joined, repeats a member with two deposits', () => {
  const members = [member(1, 1, 'A'), member(2, 2, 'B'), member(3, 3, 'C', '2025-10', false), member(4, 4, 'D', '2025-12'), member(5, 5, 'E', '2025-10', false)];
  const entries = [mk(1, 1, '2025-11', '2025-11-02', 1000), mk(2, 1, '2025-11', '2025-11-09', 1000), mk(3, 5, '2025-11', '2025-11-03', 2000)];
  const rows = A.sheetRows(members, entries, '2025-11');
  assert.deepEqual(rows.map(r => [r.member.name, r.entry ? r.entry.id : null]), [['A', 1], ['A', 2], ['B', null], ['E', 3]]);
  assert.deepEqual(rows.map(r => r.deposit), [1, 3, null, 2]);
});
test('totals per member', () => {
  const m = A.totalsByMember([mk(1, 1, '2025-10', '2025-10-01', 2000), mk(2, 1, '2025-11', '2025-11-01', 2100), mk(3, 2, '2025-11', '2025-11-01', 5)]);
  assert.equal(m.get(1), 4100); assert.equal(m.get(2), 5); assert.equal(m.get(3), undefined);
});

console.log('Missed months (rule 7: three in a row)');
test('only months whose 15th has passed count as unpaid', () => {
  const m = member(1, 1, 'A', '2026-01');
  const e = [mk(1, 1, '2026-01', '2026-01-10', 2000)];
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-10', 15), ['2026-02', '2026-03', '2026-04']);   // May is not overdue yet
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-15', 15), ['2026-02', '2026-03', '2026-04']);   // the 15th itself is still on time
  assert.deepEqual(A.unpaidMonths(m, e, '2026-05-16', 15), ['2026-02', '2026-03', '2026-04', '2026-05']);
  assert.equal(A.missedInARow(m, e, '2026-05-10', 15), 3);
  assert.equal(A.missedInARow(m, e, '2026-05-16', 15), 4);
});
test('a payment breaks the run; months before joining are never counted', () => {
  const m = member(1, 1, 'A', '2026-01');
  const e = [mk(1, 1, '2026-01', '2026-01-10', 2000), mk(2, 1, '2026-03', '2026-03-10', 2000)];
  assert.equal(A.missedInARow(m, e, '2026-05-10', 15), 1);
  assert.deepEqual(A.unpaidMonths(member(2, 2, 'B', '2026-04'), [], '2026-05-10', 15), ['2026-04']);
  assert.equal(A.missedInARow(member(3, 3, 'C', '2026-06'), [], '2026-05-10', 15), 0);
});
test('status of a month nobody has paid yet', () => {
  assert.equal(A.dueStatus('2026-06', '2026-05-10', 15), 'upcoming');
  assert.equal(A.dueStatus('2026-05', '2026-05-10', 15), 'due');
  assert.equal(A.dueStatus('2026-05', '2026-05-16', 15), 'overdue');
  assert.equal(A.dueStatus('2026-04', '2026-05-01', 15), 'overdue');
});


// ---------------------------------------------------------------- typed dates, numbers, CSV
console.log('Typed dates, Bangla formatting and CSV');
test('typed dates are always day/month/year, in Latin or Bangla digits', () => {
  assert.equal(F.parseDateInput('15/10/2026'), '2026-10-15');
  assert.equal(F.parseDateInput('5-1-2026'), '2026-01-05');
  assert.equal(F.parseDateInput('05.01.2026'), '2026-01-05');
  assert.equal(F.parseDateInput('১৫/১০/২০২৬'), '2026-10-15');
  assert.equal(F.parseDateInput('10/20/2026'), '');          // month 20 does not exist: US order is never guessed
  assert.equal(F.parseDateInput('12/10/2026'), '2026-10-12'); // ...and 12/10 is the 12th of October, not December 10th
  assert.equal(F.parseDateInput('31/02/2026'), '');
  assert.equal(F.parseDateInput('15/10/26'), '');
  assert.equal(F.parseDateInput('15/10'), '');
  assert.equal(F.parseDateInput(''), '');
  assert.equal(F.parseDateInput('abc'), '');
});
test('money, dates and months in Bangla and English', () => {
  const bn = F.makeFmt('bn'), en = F.makeFmt('en');
  assert.equal(bn.money(84100), '৳৮৪,১০০');
  assert.equal(bn.money(120000), '৳১,২০,০০০');               // lakh grouping, as people write it
  assert.equal(en.money(12315), '৳12,315');
  assert.equal(bn.date('2025-11-14'), '১৪/১১/২০২৫');
  assert.equal(en.date('2025-11-14'), '14/11/2025');
  assert.equal(bn.month('2025-10'), 'অক্টোবর ২০২৫');
  assert.equal(en.month('2025-10'), 'October 2025');
  assert.match(bn.monthName(1), /^জানুয়ার[িী]$/);               // the system's locale data picks either spelling
  assert.equal(bn.monthName(10), 'অক্টোবর');
  assert.equal(en.monthName(12), 'December');
});
test('CSV cells are quoted correctly and cannot run as spreadsheet formulas', () => {
  assert.equal(F.csvCell('plain'), 'plain');
  assert.equal(F.csvCell('a,b'), '"a,b"');
  assert.equal(F.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(F.csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(F.csvCell('+8801700000000'), '+8801700000000');   // a phone number stays a phone number
  assert.equal(F.csvCell(-5), '-5');
  assert.equal(F.toCsv([['No', 'Name'], [1, 'স্বপ্ন']]), 'No,Name\r\n1,স্বপ্ন');
});

// ---------------------------------------------------------------- the store
console.log('Data store');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bfb-store-'));
const open = (dir = tmp()) => { const s = new S.Store(dir, path.join(dir, 'Backups')); const r = s.load(); return { s, dir, r }; };
const mi = (o = {}) => ({ name: 'Test Member One', mobile: '01700-000001', occupation: 'Engineer', joined: '2025-10', monthly: 2000, active: true, ...o });
const ei = (memberId, o = {}) => ({ memberId, month: '2025-10', date: '2025-09-29', amount: 2000, fine: 0, method: 'Dutch-Bangla Bank', note: '', ...o });

test('a new data folder starts empty with the defaults from the principles', () => {
  const { s, r } = open();
  assert.equal(r.status, 'new');
  assert.deepEqual([s.db.settings.dueDay, s.db.settings.lateFine, s.db.settings.defaultMonthly], [15, 100, 2000]);
});
test('add member, ID numbers count up, rename keeps the ID number and the history', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  const b = s.saveMember(mi({ name: 'Test Member Two' }));
  assert.deepEqual([a.no, b.no], [1, 2]);
  s.saveEntry(ei(a.id));
  const renamed = s.saveMember({ ...mi({ name: 'Test Member One (renamed)' }), id: a.id });
  assert.equal(renamed.no, 1);
  assert.equal(s.db.members.find(m => m.id === a.id).name, 'Test Member One (renamed)');
  assert.equal(s.db.entries.length, 1);
});
test('member rules: name required, no duplicate names, mobile and monthly checked', () => {
  const { s } = open();
  s.saveMember(mi());
  assert.equal(code(() => s.saveMember(mi({ name: '   ' }))), 'name_required');
  assert.equal(code(() => s.saveMember(mi({ name: ' test  member one ' }))), 'name_duplicate');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', mobile: 'abc' }))), 'mobile_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', monthly: -1 }))), 'monthly_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', monthly: 10.5 }))), 'monthly_invalid');
  assert.equal(code(() => s.saveMember(mi({ name: 'X', joined: '2025-13' }))), 'joined_invalid');
  assert.equal(code(() => s.saveMember({ ...mi({ name: 'X' }), id: 999 })), 'member_not_found');
  assert.equal(s.db.members.length, 1);
});
test('a member can be renamed to their own name, and a member without deposits can be deleted', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveMember({ ...mi(), id: a.id });
  s.deleteMember(a.id);
  assert.equal(s.db.members.length, 0);
});
test('a member with deposits cannot be deleted (history must stay complete)', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  assert.equal(code(() => s.deleteMember(a.id)), 'member_has_entries');
  assert.equal(s.db.members.length, 1);
});
test('entry rules: amount, fine, month, date, member', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 0 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 12.5 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { amount: 1e10 }))), 'amount_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { fine: 2001 }))), 'fine_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { fine: -1 }))), 'fine_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { month: '2025-1' }))), 'month_invalid');
  assert.equal(code(() => s.saveEntry(ei(a.id, { date: '2025-02-30' }))), 'date_invalid');
  assert.equal(code(() => s.saveEntry(ei(777))), 'member_not_found');
  assert.equal(s.db.entries.length, 0);
  const e = s.saveEntry(ei(a.id, { amount: 2100, fine: 100, date: '2025-10-20' }));
  assert.deepEqual([e.amount, e.fine], [2100, 100]);
});
test('edit and delete an entry', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  const e = s.saveEntry(ei(a.id));
  s.saveEntry({ ...ei(a.id, { amount: 2500 }), id: e.id });
  assert.equal(s.db.entries[0].amount, 2500);
  assert.equal(code(() => s.saveEntry({ ...ei(a.id), id: 999 })), 'entry_not_found');
  s.deleteEntry(e.id);
  assert.equal(s.db.entries.length, 0);
  assert.equal(code(() => s.deleteEntry(e.id)), 'entry_not_found');
});
test('data survives closing and reopening; no temp file is left behind; ids never get reused', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  const e = s.saveEntry(ei(a.id));
  s.deleteEntry(e.id);
  const e2 = s.saveEntry(ei(a.id));
  assert.ok(e2.id > e.id);
  assert.equal(fs.existsSync(path.join(dir, 'data.json.tmp')), false);
  const again = open(dir);
  assert.equal(again.r.status, 'ok');
  assert.equal(again.s.db.members.length, 1);
  assert.equal(again.s.db.entries.length, 1);
  assert.ok(again.s.saveEntry(ei(a.id)).id > e2.id);
});
test('a failed save changes nothing in memory', () => {
  const { s } = open();
  s.saveMember(mi());
  const before = JSON.stringify(s.db.members);
  fs.mkdirSync(s.file + '.tmp');                                  // a folder where the temp file should go: the write must fail
  assert.throws(() => s.saveMember(mi({ name: 'Another' })));
  assert.equal(JSON.stringify(s.db.members), before);
});
test('settings are validated and saved', () => {
  const { s, dir } = open();
  s.saveSettings({ ...s.db.settings, orgName: '  My   Fund ', lateFine: 150, dueDay: 10, language: 'en' });
  assert.deepEqual([s.db.settings.orgName, s.db.settings.lateFine, s.db.settings.dueDay, s.db.settings.language], ['My Fund', 150, 10, 'en']);
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, dueDay: 0 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, dueDay: 32 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, lateFine: -5 })), 'settings_invalid');
  assert.equal(code(() => s.saveSettings({ ...s.db.settings, language: 'fr' })), 'settings_invalid');
  assert.equal(open(dir).s.db.settings.lateFine, 150);
});

console.log('Local backup and restore');
test('manual backup, listing, and the automatic once-a-day backup', () => {
  const { s } = open();
  assert.equal(s.listBackups().length, 0);
  const a = s.saveMember(mi());                                    // first change of the day
  s.saveEntry(ei(a.id));
  const autos = s.listBackups().filter(b => b.kind === 'Auto');
  assert.equal(autos.length, 1);                                   // ...but only one for the day
  assert.equal(autos[0].fileName, `Auto_${A.todayISO()}.json`);
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, autos[0].fileName), 'utf8')).entries.length, 1);   // and it holds the newest state, not the first
  s.saveEntry(ei(a.id, { month: '2025-11', date: '2025-11-02' }));
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, autos[0].fileName), 'utf8')).entries.length, 2);
  const m = s.backupNow('Manual');
  assert.ok(m.fileName.startsWith('Manual_'));
  assert.equal(s.listBackups().filter(b => b.kind === 'Manual').length, 1);
});
test('automatic backup can be switched off', () => {
  const { s } = open();
  s.saveSettings({ ...s.db.settings, autoBackup: false });
  s.saveMember(mi());
  assert.equal(s.listBackups().filter(b => b.kind === 'Auto').length, 0);
});
test('restore brings the old data back and first saves today\'s data as a PreRestore backup', () => {
  const { s } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  const b = s.backupNow('Manual');
  s.saveEntry(ei(a.id, { month: '2025-11', date: '2025-11-02' }));
  s.saveMember(mi({ name: 'Later Member' }));
  assert.equal(s.db.entries.length, 2);
  s.restoreBackup(b.fileName);
  assert.equal(s.db.entries.length, 1);
  assert.equal(s.db.members.length, 1);
  assert.equal(s.listBackups().filter(x => x.kind === 'PreRestore').length, 1);
  const pre = s.listBackups().find(x => x.kind === 'PreRestore');
  assert.equal(S.parseDb(fs.readFileSync(path.join(s.backupsDir, pre.fileName), 'utf8')).entries.length, 2);   // nothing was lost by restoring
  assert.equal(s.saveEntry(ei(a.id, { month: '2025-12', date: '2025-12-02' })).id, 2);                             // numbering continues from the restored data
});
test('bad restore files are refused and change nothing', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  const bad = [
    ['not json', 'hello'],
    ['wrong app', JSON.stringify({ app: 'other', schema: 1, members: [], entries: [], settings: {} })],
    ['entry of unknown member', JSON.stringify({ app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [], entries: [{ id: 1, memberId: 5, month: '2025-10', date: '2025-10-01', amount: 5, fine: 0 }] })],
    ['fine bigger than amount', JSON.stringify({ app: 'bondhu-fund-basic', schema: 1, settings: {}, members: [{ id: 1, no: 1, name: 'A', joined: '2025-10', monthly: 1 }], entries: [{ id: 1, memberId: 1, month: '2025-10', date: '2025-10-01', amount: 5, fine: 9 }] })],
    ['from the future', JSON.stringify({ app: 'bondhu-fund-basic', schema: 99, settings: {}, members: [], entries: [] })],
  ];
  for (const [name, body] of bad) {
    const f = path.join(dir, 'bad.json');
    fs.writeFileSync(f, body);
    assert.equal(code(() => s.restoreFrom(f)), 'restore_invalid', name);
  }
  assert.equal(code(() => s.restoreFrom(path.join(dir, 'missing.json'))), 'file_not_found');
  assert.equal(code(() => s.restoreBackup('../data.json')), 'file_not_found');                                  // only files inside Backups
  assert.equal(s.db.members.length, 1);
  assert.equal(s.db.entries.length, 1);
});
test('a copy saved elsewhere (USB stick) can be restored on another computer', () => {
  const one = open(); const a = one.s.saveMember(mi()); one.s.saveEntry(ei(a.id));
  const usb = path.join(tmp(), 'copy.json');
  one.s.exportTo(usb);
  const two = open();
  two.s.restoreFrom(usb);
  assert.equal(two.s.db.members[0].name, 'Test Member One');
  assert.equal(two.s.db.entries.length, 1);
});
test('a damaged data file is set aside and the newest good backup is used', () => {
  const { s, dir } = open();
  const a = s.saveMember(mi());
  s.saveEntry(ei(a.id));
  fs.writeFileSync(s.file, '{ this is broken');
  const again = open(dir);
  assert.equal(again.r.status, 'recovered');
  assert.equal(again.s.db.entries.length, 1);
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.damaged-')));
  assert.equal(S.parseDb(fs.readFileSync(again.s.file, 'utf8')).members.length, 1);                              // and the recovered data was written back
});
test('a damaged data file with no backup starts empty but keeps the damaged file', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'data.json'), 'garbage');
  const { r, s } = open(dir);
  assert.equal(r.status, 'empty');
  assert.equal(s.db.members.length, 0);
  assert.ok(fs.readdirSync(dir).some(f => f.startsWith('data.damaged-')));
});
test('automatic backups are pruned to the number to keep', () => {
  const { s } = open();
  s.saveSettings({ ...s.db.settings, backupKeep: 2 });
  s.saveMember(mi());
  for (const d of ['2026-01-01', '2026-01-02', '2026-01-03']) {
    fs.writeFileSync(path.join(s.backupsDir, `Auto_${d}.json`), JSON.stringify(s.db));
    fs.utimesSync(path.join(s.backupsDir, `Auto_${d}.json`), new Date(d), new Date(d));
  }
  s.backupNow('Auto');
  assert.equal(s.listBackups().filter(b => b.kind === 'Auto').length, 2);
});

fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log('Failed: ' + failures.join('; ')); process.exit(1); }
