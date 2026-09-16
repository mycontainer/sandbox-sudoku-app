'use client';

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Difficulty, findHint, generatePuzzle, isAllowed, peers } from '../lib/sudoku';

type InputMode = 'cell' | 'number';
type ValidationMode = 'immediate' | 'lives' | 'manual';
type Theme = 'auto' | 'light' | 'dark';
type Settings = { inputMode: InputMode; autoClean: boolean; validation: ValidationMode; haptics: boolean; theme: Theme };
type Snapshot = { board: number[]; notes: number[][]; mistakes: number };
type Game = Snapshot & { id: string; puzzle: number[]; solution: number[]; difficulty: Difficulty; seed: string; daily: boolean; elapsed: number; completed: boolean; paused: boolean; startedAt: string; undo: Snapshot[]; redo: Snapshot[] };
type DifficultyStats = { played: number; won: number; currentStreak: number; bestStreak: number; bestTime: number | null; totalTime: number };
type Stats = Record<Difficulty, DifficultyStats> & { completedDaily: string[]; lastWinDate: string | null };

const LABELS: Record<Difficulty, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer', expert: 'Experte' };
const EMPTY_NOTES = () => Array.from({ length: 81 }, () => [] as number[]);
const initialSettings: Settings = { inputMode: 'cell', autoClean: true, validation: 'lives', haptics: true, theme: 'auto' };
const emptyDifficultyStats = (): DifficultyStats => ({ played: 0, won: 0, currentStreak: 0, bestStreak: 0, bestTime: null, totalTime: 0 });
const initialStats: Stats = { easy: emptyDifficultyStats(), medium: emptyDifficultyStats(), hard: emptyDifficultyStats(), expert: emptyDifficultyStats(), completedDaily: [], lastWinDate: null };

function dateKey(date = new Date()) { return date.toISOString().slice(0, 10); }
function makeGame(difficulty: Difficulty, daily = false, seed = daily ? `daily:${dateKey()}` : `game:${Date.now()}:${Math.random()}`): Game {
  const generated = generatePuzzle(difficulty, seed);
  return { id: seed, puzzle: generated.puzzle, solution: generated.solution, board: [...generated.puzzle], notes: EMPTY_NOTES(), difficulty, seed, daily, elapsed: 0, mistakes: 0, completed: false, paused: false, startedAt: new Date().toISOString(), undo: [], redo: [] };
}
function formatTime(seconds: number) { const h = Math.floor(seconds / 3600); const m = Math.floor((seconds % 3600) / 60); const s = seconds % 60; return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`; }
function vibrate(settings: Settings, pattern: number | number[]) { if (settings.haptics && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern); }
function snapshot(game: Game): Snapshot { return { board: [...game.board], notes: game.notes.map((note) => [...note]), mistakes: game.mistakes }; }
function sameDay(a: string, b: string) { return a === b; }
function yesterday(key: string) { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return dateKey(d); }

export default function Home() {
  const [game, setGame] = useState<Game>(() => makeGame('medium', true));
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [stats, setStats] = useState<Stats>(initialStats);
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [noteMode, setNoteMode] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'stats' | 'settings' | null>(null);
  const [notice, setNotice] = useState('');
  const [checkedWrong, setCheckedWrong] = useState<number[]>([]);
  const [hinted, setHinted] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState('');
  const importRef = useRef<HTMLInputElement>(null);
  const hintRef = useRef<{ index: number; stage: number } | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const savedGame = localStorage.getItem('neun.game');
        const savedSettings = localStorage.getItem('neun.settings');
        const savedStats = localStorage.getItem('neun.stats');
        if (savedGame) setGame(JSON.parse(savedGame));
        if (savedSettings) setSettings({ ...initialSettings, ...JSON.parse(savedSettings) });
        if (savedStats) setStats({ ...initialStats, ...JSON.parse(savedStats) });
        else setStats((current) => ({ ...current, medium: { ...current.medium, played: 1 } }));
      } catch { setNotice('Gespeicherte Daten konnten nicht gelesen werden.'); }
      setReady(true);
      setInstalled(window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone);
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    const onInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event); };
    window.addEventListener('beforeinstallprompt', onInstall);
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); setInstallMessage('Neun wurde installiert. Du kannst die App jetzt über dein App-Symbol öffnen.'); };
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => { if (ready) localStorage.setItem('neun.game', JSON.stringify(game)); }, [game, ready]);
  useEffect(() => { if (ready) localStorage.setItem('neun.settings', JSON.stringify(settings)); }, [settings, ready]);
  useEffect(() => { if (ready) localStorage.setItem('neun.stats', JSON.stringify(stats)); }, [stats, ready]);
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  useEffect(() => {
    if (game.completed || game.paused) return;
    const timer = window.setInterval(() => setGame((current) => current.completed || current.paused ? current : { ...current, elapsed: current.elapsed + 1 }), 1000);
    return () => window.clearInterval(timer);
  }, [game.completed, game.paused]);
  useEffect(() => {
    const onVisibility = () => { if (document.hidden) setGame((current) => current.completed ? current : { ...current, paused: true }); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const finish = useCallback((finished: Game) => {
    vibrate(settings, [80, 40, 120]);
    setNotice('Geschafft! Das Rätsel ist gelöst.');
    const today = dateKey();
    setStats((current) => {
      const old = current[finished.difficulty];
      const consecutive = current.lastWinDate && (sameDay(current.lastWinDate, today) || sameDay(current.lastWinDate, yesterday(today)));
      const streak = sameDay(current.lastWinDate || '', today) ? old.currentStreak : consecutive ? old.currentStreak + 1 : 1;
      return { ...current, [finished.difficulty]: { ...old, won: old.won + 1, currentStreak: streak, bestStreak: Math.max(old.bestStreak, streak), bestTime: old.bestTime === null ? finished.elapsed : Math.min(old.bestTime, finished.elapsed), totalTime: old.totalTime + finished.elapsed }, completedDaily: finished.daily && !current.completedDaily.includes(dateKey(new Date(finished.startedAt))) ? [...current.completedDaily, dateKey(new Date(finished.startedAt))] : current.completedDaily, lastWinDate: today };
    });
  }, [settings]);

  const commitValue = useCallback((index: number, value: number) => {
    setGame((current) => {
      if (current.puzzle[index] || current.completed || current.paused) return current;
      const before = snapshot(current);
      const notes = current.notes.map((item) => [...item]);
      const board = [...current.board];
      let mistakes = current.mistakes;
      if (noteMode && value) {
        const set = new Set(notes[index]);
        if (set.has(value)) set.delete(value); else set.add(value);
        notes[index] = [...set].sort();
      } else {
        const nextValue = board[index] === value ? 0 : value;
        board[index] = nextValue;
        notes[index] = [];
        if (nextValue && nextValue !== current.solution[index] && settings.validation !== 'manual') {
          mistakes++;
          vibrate(settings, [45, 35, 45]);
          setNotice(settings.validation === 'lives' && mistakes >= 3 ? 'Drei Fehler – du kannst trotzdem weiterspielen.' : 'Diese Zahl passt hier nicht.');
        } else vibrate(settings, 12);
        if (nextValue && settings.autoClean) for (const peer of peers(index)) notes[peer] = notes[peer].filter((candidate) => candidate !== nextValue);
      }
      const completed = board.every((cell, cellIndex) => cell === current.solution[cellIndex]);
      const next = { ...current, board, notes, mistakes, completed, undo: [...current.undo, before], redo: [] };
      if (completed) queueMicrotask(() => finish(next));
      return next;
    });
    setCheckedWrong([]);
    hintRef.current = null;
  }, [finish, noteMode, settings]);

  const chooseCell = (index: number) => {
    setSelected(index);
    if (settings.inputMode === 'number' && selectedNumber && !game.puzzle[index]) commitValue(index, selectedNumber);
  };
  const chooseNumber = (value: number) => {
    setSelectedNumber(value);
    if (settings.inputMode === 'cell' && selected !== null) commitValue(selected, value);
  };
  const undo = () => setGame((current) => {
    const previous = current.undo.at(-1); if (!previous) return current;
    return { ...current, ...previous, completed: false, undo: current.undo.slice(0, -1), redo: [...current.redo, snapshot(current)] };
  });
  const redo = () => setGame((current) => {
    const next = current.redo.at(-1); if (!next) return current;
    return { ...current, ...next, undo: [...current.undo, snapshot(current)], redo: current.redo.slice(0, -1) };
  });
  const startGame = (difficulty: Difficulty, daily = false) => {
    const next = makeGame(difficulty, daily);
    setGame(next); setSelected(null); setSelectedNumber(null); setPanel(null); setCheckedWrong([]); setNotice(daily ? 'Das heutige Rätsel ist bereit.' : `${LABELS[difficulty]}es Rätsel gestartet.`);
    setStats((current) => ({ ...current, [difficulty]: { ...current[difficulty], played: current[difficulty].played + 1 } }));
  };
  const useHint = () => {
    const hint = findHint(game.board, game.solution); if (!hint) return;
    if (hintRef.current?.index === hint.index) {
      commitValue(hint.index, hint.value); setNotice(`Hinweis eingetragen: ${hint.value}.`); setHinted(null);
    } else {
      hintRef.current = { index: hint.index, stage: 1 }; setSelected(hint.index); setHinted(hint.index); setNotice(hint.reason + ' Noch einmal tippen, um die Zahl einzutragen.');
    }
  };
  const checkBoard = () => {
    const wrong = game.board.flatMap((value, index) => value && value !== game.solution[index] ? [index] : []);
    setCheckedWrong(wrong);
    if (wrong.length) { setNotice(`${wrong.length} ${wrong.length === 1 ? 'Feld ist' : 'Felder sind'} noch falsch.`); vibrate(settings, 45); }
    else if (game.board.every(Boolean)) setGame((current) => { const next = { ...current, completed: true }; queueMicrotask(() => finish(next)); return next; });
    else setNotice('Bis hierhin ist alles richtig.');
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), game, settings, stats }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `neun-backup-${dateKey()}.json`; link.click(); URL.revokeObjectURL(url); setNotice('Backup wurde gespeichert.');
  };
  const importData = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    try { const data = JSON.parse(await file.text()); if (!data.game || !data.settings || !data.stats) throw new Error(); setGame(data.game); setSettings({ ...initialSettings, ...data.settings }); setStats({ ...initialStats, ...data.stats }); setPanel(null); setNotice('Backup wurde wiederhergestellt.'); } catch { setNotice('Diese Backup-Datei ist ungültig.'); }
    event.target.value = '';
  };
  const install = async () => {
    if (!installPrompt) {
      setInstallMessage('Dein Browser bietet gerade keinen direkten Installationsdialog an. Folge der Anleitung unten oder öffne diese Seite in Chrome bzw. Safari.');
      document.getElementById('install-guide')?.focus();
      return;
    }
    const prompt = installPrompt as Event & { prompt: () => Promise<{ outcome: string }> };
    setInstallPrompt(null);
    try {
      const choice = await prompt.prompt();
      setInstallMessage(choice.outcome === 'accepted' ? 'Installation angefragt. Folge den Hinweisen deines Browsers.' : 'Installation abgebrochen. Du kannst Neun weiterhin im Browser spielen.');
    } catch {
      setInstallMessage('Der Installationsdialog konnte nicht geöffnet werden. Nutze bitte die Anleitung unten.');
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (panel) return;
      if (/^[1-9]$/.test(event.key)) chooseNumber(Number(event.key));
      else if ((event.key === 'Backspace' || event.key === 'Delete') && selected !== null) commitValue(selected, 0);
      else if (event.key.toLowerCase() === 'n') setNoteMode((value) => !value);
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if (selected !== null && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); const delta = { ArrowUp:-9, ArrowDown:9, ArrowLeft:-1, ArrowRight:1 }[event.key] || 0; setSelected(Math.max(0, Math.min(80, selected + delta))); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  const selectedValue = selected === null ? 0 : game.board[selected];
  const selectedRow = selected === null ? -1 : Math.floor(selected / 9);
  const selectedCol = selected === null ? -1 : selected % 9;
  const remaining = useMemo(() => Array.from({ length: 9 }, (_, digit) => 9 - game.board.filter((value, index) => value === digit + 1 && value === game.solution[index]).length), [game.board, game.solution]);
  const conflict = (index: number) => !!game.board[index] && (!isAllowed(game.board, index, game.board[index]) || ((settings.validation !== 'manual' || checkedWrong.includes(index)) && game.board[index] !== game.solution[index]));
  const greeting = new Date().getHours() < 12 ? 'Guten Morgen.' : new Date().getHours() < 18 ? 'Guten Tag.' : 'Guten Abend.';

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setPanel('menu')} aria-label="Startmenü öffnen"><span className="brand-mark">9</span><span>Neun</span></button>
        <div className="header-actions"><button className="pause-button" onClick={() => setGame((current) => ({ ...current, paused: !current.paused }))}>{game.paused ? 'Weiter' : 'Pause'}</button><button className="icon-button" onClick={() => setPanel('menu')} aria-label="Menü öffnen">•••</button></div>
      </header>
      <section className="game" aria-label="Sudoku-Spiel">
        <div className="game-heading">
          <div><p className="eyebrow">{game.daily ? 'Sudoku des Tages' : LABELS[game.difficulty]}</p><h1>{greeting}</h1></div>
          <div className="timer"><span>{settings.validation === 'lives' ? `Fehler ${game.mistakes}/3` : LABELS[game.difficulty]}</span><strong>{formatTime(game.elapsed)}</strong></div>
        </div>
        <div className={`board ${game.paused ? 'is-paused' : ''}`} role="grid" aria-label={`Sudoku, Schwierigkeitsgrad ${LABELS[game.difficulty]}`}>
          {game.board.map((value, index) => {
            const row = Math.floor(index / 9), col = index % 9;
            const related = selected !== null && (row === selectedRow || col === selectedCol || (Math.floor(row / 3) === Math.floor(selectedRow / 3) && Math.floor(col / 3) === Math.floor(selectedCol / 3)));
            const same = !!value && value === selectedValue;
            const classes = ['cell', game.puzzle[index] ? 'given' : '', related ? 'related' : '', same ? 'same' : '', selected === index ? 'selected' : '', conflict(index) ? 'wrong' : '', hinted === index ? 'hinted' : ''].filter(Boolean).join(' ');
            return <button className={classes} key={index} role="gridcell" aria-selected={selected === index} aria-label={`Zeile ${row + 1}, Spalte ${col + 1}${value ? `, ${value}` : ', leer'}`} onClick={() => chooseCell(index)} disabled={game.paused}>{value ? <span className="cell-value">{value}</span> : <span className="notes">{Array.from({ length: 9 }, (_, i) => <i key={i}>{game.notes[index].includes(i + 1) ? i + 1 : ''}</i>)}</span>}</button>;
          })}
          {game.paused && <button className="pause-overlay" onClick={() => setGame((current) => ({ ...current, paused: false }))}><span>Ⅱ</span><strong>Spiel pausiert</strong><small>Tippen zum Fortsetzen</small></button>}
        </div>
        <div className="tools" aria-label="Spielwerkzeuge">
          <button onClick={undo} disabled={!game.undo.length}><span>↶</span>Zurück</button>
          <button className={noteMode ? 'active' : ''} onClick={() => setNoteMode((value) => !value)} aria-pressed={noteMode}><span>✎</span>Notizen</button>
          <button onClick={useHint}><span>◇</span>Hinweis</button>
          <button onClick={checkBoard}><span>✓</span>Prüfen</button>
          <button onClick={redo} disabled={!game.redo.length}><span>↷</span>Vor</button>
        </div>
        <div className="keypad" aria-label="Ziffernblock">
          {Array.from({ length: 9 }, (_, i) => <button key={i} className={selectedNumber === i + 1 ? 'active' : ''} onClick={() => chooseNumber(i + 1)} disabled={!remaining[i]} aria-label={`${i + 1}, noch ${remaining[i]} mal`}><strong>{i + 1}</strong><small>{remaining[i]}</small></button>)}
        </div>
        <p className={`notice ${notice ? 'show' : ''}`} role="status" aria-live="polite">{notice || 'Bereit'}</p>
      </section>

      <section className="project-info" aria-labelledby="project-title">
        <p className="eyebrow">Eine kleine Pause für deinen Kopf</p>
        <h2 id="project-title">Neun. Dein Sudoku für jeden Tag.</h2>
        <p>Ein ruhiges Sudoku-Projekt für zwischendurch: Löse das Tagesrätsel oder wähle aus vier Schwierigkeitsstufen. Notizen, Hinweise und unbegrenztes Rückgängigmachen helfen dir, deinen eigenen Lösungsweg zu finden.</p>
        <p>Du spielst direkt im Browser, ohne Konto. Spielstände und Statistiken bleiben auf deinem Gerät. Im Menü kannst du sie als JSON-Backup sichern und wiederherstellen.</p>
        <a className="install-link" href="#install">Neun installieren ↓</a>

        <div className="install-card" id="install">
          <h2>Dein Sudoku auf dem Startbildschirm</h2>
          <p>Installiere Neun als Web-App – direkt über deinen Browser und ohne App Store.</p>
          <button className="install-button" onClick={install} disabled={installed}>{installed ? 'Neun ist installiert' : 'Neun installieren'}</button>
          <p className="install-status" role="status" aria-live="polite">{installMessage}</p>
          <div id="install-guide" tabIndex={-1}>
            <h3>So funktioniert’s</h3>
            <ol>
              <li><strong>Android:</strong> Öffne diese Seite in Chrome und tippe auf „Neun installieren“. Alternativ wähle im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ und bestätige.</li>
              <li><strong>iPhone / iPad:</strong> Öffne die Seite in Safari. Wähle „Teilen“ → „Zum Home-Bildschirm“ und bestätige mit „Hinzufügen“. Falls angeboten, aktiviere „Als Web-App öffnen“.</li>
              <li><strong>Computer:</strong> Nutze in Chrome oder Edge den Installieren-Button oder das Installationssymbol in der Adressleiste, sofern dein Browser es anbietet.</li>
            </ol>
          </div>
          <p className="install-note">Für die erste Nutzung brauchst du Internet. Lass die App einmal vollständig laden, damit sie ihre Dateien für das Offline-Spielen speichern kann. Deine Daten gehören zum jeweiligen Browser und Gerät – sichere sie vor einem Wechsel über „Backup exportieren“.</p>
        </div>
      </section>

      {panel && <div className="modal-backdrop" onMouseDown={() => setPanel(null)}><section className="modal" role="dialog" aria-modal="true" aria-label={panel === 'stats' ? 'Statistiken' : panel === 'settings' ? 'Einstellungen' : 'Menü'} onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head"><div><p className="eyebrow">Neun</p><h2>{panel === 'stats' ? 'Deine Statistik' : panel === 'settings' ? 'Einstellungen' : 'Was möchtest du spielen?'}</h2></div><button onClick={() => setPanel(null)} aria-label="Schließen">×</button></div>
        {panel === 'menu' && <>
          <button className="daily-card" onClick={() => startGame('medium', true)}><span><small>Jeden Tag neu</small><strong>Sudoku des Tages</strong></span><b>→</b></button>
          <div className="difficulty-grid">{(['easy','medium','hard','expert'] as Difficulty[]).map((difficulty) => <button key={difficulty} onClick={() => startGame(difficulty)}><strong>{LABELS[difficulty]}</strong><small>{difficulty === 'easy' ? '42 Hinweise' : difficulty === 'medium' ? '36 Hinweise' : difficulty === 'hard' ? '30 Hinweise' : '25 Hinweise'}</small></button>)}</div>
          <div className="menu-list"><button onClick={() => setPanel('stats')}>Statistiken <span>→</span></button><button onClick={() => setPanel('settings')}>Einstellungen <span>→</span></button>{installPrompt && <button onClick={install}>Auf Startbildschirm installieren <span>↓</span></button>}<button onClick={exportData}>Backup exportieren <span>↓</span></button><button onClick={() => importRef.current?.click()}>Backup importieren <span>↑</span></button></div>
        </>}
        {panel === 'stats' && <div className="stats-list">{(['easy','medium','hard','expert'] as Difficulty[]).map((difficulty) => { const item = stats[difficulty]; return <article key={difficulty}><div className="stat-title"><h3>{LABELS[difficulty]}</h3><span>{item.played ? Math.round(item.won / item.played * 100) : 0}% gewonnen</span></div><div className="stat-grid"><span><small>Gespielt</small><b>{item.played}</b></span><span><small>Serie</small><b>{item.currentStreak}</b></span><span><small>Beste Serie</small><b>{item.bestStreak}</b></span><span><small>Bestzeit</small><b>{item.bestTime === null ? '–' : formatTime(item.bestTime)}</b></span><span><small>Ø Zeit</small><b>{item.won ? formatTime(Math.round(item.totalTime / item.won)) : '–'}</b></span></div></article>; })}<p className="daily-history">Tagesrätsel gelöst: <strong>{stats.completedDaily.length}</strong></p></div>}
        {panel === 'settings' && <div className="settings-list">
          <label><span><strong>Eingabe</strong><small>Zelle oder Ziffer zuerst</small></span><select value={settings.inputMode} onChange={(e) => setSettings({ ...settings, inputMode: e.target.value as InputMode })}><option value="cell">Zelle zuerst</option><option value="number">Ziffer zuerst</option></select></label>
          <label><span><strong>Fehlerprüfung</strong><small>Wann Fehler markiert werden</small></span><select value={settings.validation} onChange={(e) => setSettings({ ...settings, validation: e.target.value as ValidationMode })}><option value="immediate">Sofort</option><option value="lives">Drei Leben</option><option value="manual">Nur manuell</option></select></label>
          <label><span><strong>Design</strong><small>Hell, dunkel oder System</small></span><select value={settings.theme} onChange={(e) => setSettings({ ...settings, theme: e.target.value as Theme })}><option value="auto">System</option><option value="light">Hell</option><option value="dark">Dunkel</option></select></label>
          <label><span><strong>Notizen bereinigen</strong><small>Kandidaten automatisch entfernen</small></span><input type="checkbox" checked={settings.autoClean} onChange={(e) => setSettings({ ...settings, autoClean: e.target.checked })} /></label>
          <label><span><strong>Haptisches Feedback</strong><small>Vibration bei Eingaben</small></span><input type="checkbox" checked={settings.haptics} onChange={(e) => setSettings({ ...settings, haptics: e.target.checked })} /></label>
        </div>}
      </section></div>}
      <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={importData} />
      {game.completed && <div className="win-card" role="dialog" aria-modal="true"><span className="win-mark">✓</span><p className="eyebrow">Gelöst</p><h2>Sehr schön.</h2><p>Du hast das Rätsel in <strong>{formatTime(game.elapsed)}</strong> gelöst.</p><button onClick={() => startGame(game.difficulty)}>Nächstes Sudoku</button><button className="quiet" onClick={() => setGame((current) => ({ ...current, completed: false, paused: true }))}>Schließen</button></div>}
    </main>
  );
}
