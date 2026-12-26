import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ensureProfile, getHistory, getLeaderboard, login, refuel, syncPoints, type Leader, type Refuel as RefuelRecord, type User } from './api';
import AuthScreen from './AuthScreen';
import { firebaseAuth } from './firebase';
import { watchUser } from './realtime';

type Screen = 'today' | 'history' | 'leaderboard';

function clock(seconds: number): string {
  const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function syncClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${Math.max(1, minutes)}m`;
}

function formatTime(date: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(date));
  } catch { return new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
}

function DropIcon({ size = 26 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 28 34" fill="none" aria-hidden="true">
    <path d="M14 2C14 2 3.2 15.3 3.2 21.2a10.8 10.8 0 1 0 21.6 0C24.8 15.3 14 2 14 2Z" fill="currentColor" />
    <path d="M8.6 22.2c.2 2.6 2.1 4.5 4.3 4.8" stroke="#fff" strokeOpacity=".7" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

function ProgressRing({ value }: { value: number }) {
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, value) / 100);
  return <div className="ring-wrap" aria-label={`${Math.round(value)} percent of daily water goal`}>
    <svg className="progress-ring" viewBox="0 0 200 200" aria-hidden="true">
      <circle className="ring-track" cx="100" cy="100" r={radius} />
      <circle className="ring-progress" cx="100" cy="100" r={radius} strokeDasharray={circumference} strokeDashoffset={offset} />
    </svg>
    <div className="ring-center">
      <div className="ring-drop"><DropIcon size={24} /></div>
      <strong>{(Math.min(2500, value * 25)).toLocaleString()}<span>ml</span></strong>
      <span className="ring-caption">of 2,500 ml</span>
    </div>
  </div>;
}

export default function App() {
  const [token, setToken] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [history, setHistory] = useState<RefuelRecord[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [screen, setScreen] = useState<Screen>('today');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncSeconds, setSyncSeconds] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [leadersLoaded, setLeadersLoaded] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');

  useEffect(() => {
    let active = true;
    let stopUser: (() => void) | undefined;
    let resultUid = '';
    const webApp = window.Telegram?.WebApp;
    webApp?.ready();
    webApp?.expand();
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const startUserListener = () => {
      stopUser?.();
      stopUser = undefined;
      if (document.visibilityState !== 'visible') return;
      stopUser = watchUser(resultUid, (nextUser) => {
        if (!active) return;
        setUser(nextUser);
        setSeconds(nextUser.cooldown_seconds);
        setSyncSeconds(nextUser.points_sync_cooldown_seconds);
        setLoading(false);
      }, (error) => {
        if (!active) return;
        setFailure(error.message);
        setLoading(false);
      });
    };
    const activateAccount = (uid: string, idToken: string) => {
      resultUid = uid;
      setToken(idToken);
      setFailure('');
      startUserListener();
      document.addEventListener('visibilitychange', startUserListener);
    };
    let unsubscribeAuth: (() => void) | undefined;
    if (webApp?.initData) {
      void login(webApp.initData, timezone)
        .then((result) => { if (active) activateAccount(result.uid, result.token); })
        .catch((error: unknown) => { if (active) setFailure(error instanceof Error ? error.message : 'Could not sign in.'); })
        .finally(() => { if (active && !stopUser) setLoading(false); });
    } else {
      unsubscribeAuth = onAuthStateChanged(firebaseAuth, async (account) => {
        if (!active) return;
        if (!account) {
          stopUser?.();
          stopUser = undefined;
          resultUid = '';
          setToken('');
          setUser(null);
          setFailure('');
          setLoading(false);
          return;
        }
        setLoading(true);
        try {
          const idToken = await account.getIdToken();
          await ensureProfile(idToken, timezone);
          if (active) activateAccount(account.uid, idToken);
        } catch (error) {
          if (active) setFailure(error instanceof Error ? error.message : 'Could not load your account.');
        } finally {
          if (active) setLoading(false);
        }
      });
    }
    return () => {
      active = false;
      unsubscribeAuth?.();
      stopUser?.();
      document.removeEventListener('visibilitychange', startUserListener);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    if (screen === 'history' && !historyLoaded) {
      void getHistory(token).then((result) => { setHistory(result.history); setHistoryLoaded(true); })
        .catch((error: unknown) => setFailure(error instanceof Error ? error.message : 'History could not load.'));
    }
    if (screen === 'leaderboard' && !leadersLoaded) {
      void getLeaderboard(token).then((result) => { setLeaders(result.leaderboard); setLeadersLoaded(true); })
        .catch((error: unknown) => setFailure(error instanceof Error ? error.message : 'Leaderboard could not load.'));
    }
  }, [screen, token, historyLoaded, leadersLoaded]);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [seconds > 0]);

  useEffect(() => {
    if (syncSeconds <= 0) return;
    const timer = window.setInterval(() => setSyncSeconds((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [syncSeconds > 0]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const dailyMl = user?.daily_ml ?? 0;
  const tapsToday = user?.daily_taps ?? 0;
  const progress = Math.min(100, dailyMl / 25);
  const remainingMl = Math.max(0, 2500 - dailyMl);

  const handleRefuel = async () => {
    if (!token || busy || seconds > 0 || tapsToday >= 12) return;
    setBusy(true);
    setFailure('');
    try {
      const result = await refuel(token);
      setUser((current) => current ? {
        ...current,
        ...result.user,
        daily_taps: result.tapsToday,
        cooldown_seconds: result.cooldownSeconds,
      } : current);
      setSeconds(result.cooldownSeconds ?? 1800);
      if (historyLoaded) setHistory((current) => [result.refuel, ...current.filter((item) => item.id !== result.refuel.id)].slice(0, 20));
      if (leadersLoaded) setLeaders((current) => current.map((leader) => leader.uid === result.user.id
        ? { ...leader, points: result.user.points, streak: result.user.streak, daily_ml: result.user.daily_ml }
        : leader).sort((a, b) => b.points - a.points || b.streak - a.streak));
      setNotice(`+${result.earned} points${result.dailyStreakBonus ? ` · +${result.dailyStreakBonus} streak bonus` : ''}`);
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('medium');
    } catch (error) {
      const issue = error as Error & { retryAfterSeconds?: number };
      if (issue.retryAfterSeconds) setSeconds(issue.retryAfterSeconds);
      setFailure(issue.message || 'Could not log this refill. Please try again.');
    } finally { setBusy(false); }
  };

  const handleSyncPoints = async () => {
    if (!token || syncBusy || syncSeconds > 0) return;
    setSyncBusy(true);
    setFailure('');
    try {
      const result = await syncPoints(token);
      setUser((current) => current ? { ...current, points: result.points } : current);
      setSyncSeconds(Math.max(0, Math.ceil((result.nextSyncAt - Date.now()) / 1000)));
      setNotice(`Daily points snapshot saved · ${result.points.toLocaleString()} pts`);
    } catch (error) {
      const issue = error as Error & { retryAfterSeconds?: number };
      if (issue.retryAfterSeconds) setSyncSeconds(issue.retryAfterSeconds);
      setFailure(issue.message || 'Points could not sync. Try again later.');
    } finally { setSyncBusy(false); }
  };

  if (loading) return <div className="loading-screen"><div className="loader-drop"><DropIcon /></div><span>Getting your day ready…</span></div>;

  const isTelegram = Boolean(window.Telegram?.WebApp?.initData);

  if (!isTelegram && failure && !token) return <div className="launch-screen">
    <div className="launch-mark"><DropIcon size={32} /></div>
    <span className="eyebrow">COULDN’T CONNECT</span>
    <h1>Your water story<br />is waiting.</h1>
    <p>{failure}</p>
    <button className="refuel-button retry-button" onClick={() => window.location.reload()}>Try again</button>
  </div>;

  if (!isTelegram && !token) return <AuthScreen />;

  if (failure && !token) return <div className="launch-screen">
    <div className="launch-mark"><DropIcon size={32} /></div>
    <span className="eyebrow">COULDN’T CONNECT</span>
    <h1>Your water story<br />is waiting.</h1>
    <p>{failure}</p>
    <button className="refuel-button retry-button" onClick={() => window.location.reload()}>Try again</button>
  </div>;

  const displayName = user?.username ? `@${user.username}` : 'Hydration crew';

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><DropIcon size={19} /></div><span>HTOWO</span></div>
      <div className="today-date"><span className="online-dot" /> TODAY <b>·</b> YOUR HYDRATION</div>
      {isTelegram ? <div className="avatar">{user?.username?.[0]?.toUpperCase() ?? 'H'}</div> : <button className="signout-button" onClick={() => void signOut(firebaseAuth)}>Sign out</button>}
    </header>

    <section className="welcome-row">
      <div><span className="eyebrow">A FRESH START, EVERY DAY</span><h1>Keep your rhythm<span>.</span></h1><p>Good to see you, {displayName}.</p></div>
      <div className="sun-mark" aria-hidden="true"><span /></div>
    </section>

    <section className="hero-card">
      <div className="hero-glow" />
      <div className="hero-topline"><div><span className="eyebrow pale">TODAY’S PROGRESS</span><h2>Your daily goal</h2></div><div className="goal-pill"><span /> 2,500 ml</div></div>
      <ProgressRing value={progress} />
      <div className="goal-copy"><strong>{remainingMl ? `${remainingMl.toLocaleString()} ml to go` : 'Daily goal reached'}</strong><span>{dailyMl.toLocaleString()} ml logged today</span></div>
      <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
      <button className={`refuel-button ${seconds > 0 || tapsToday >= 12 ? 'is-cooling' : ''}`} onClick={handleRefuel} disabled={busy || seconds > 0 || tapsToday >= 12}>
        <span className="button-icon"><DropIcon size={19} /></span>
        <span>{busy ? 'Logging your refill…' : tapsToday >= 12 ? 'Daily limit reached' : seconds > 0 ? `Ready in ${clock(seconds)}` : 'Refueled'}</span>
        {seconds <= 0 && tapsToday < 12 && !busy && <span className="button-arrow">↗</span>}
      </button>
      <div className="button-note">{tapsToday >= 12 ? 'You’ve logged all 12 refills for today.' : seconds > 0 ? 'A little space between glasses keeps it steady.' : 'One glass · 250 ml · +10 points'}</div>
    </section>

    <section className="stats-row">
      <article className="stat-card points-card"><div className="stat-head"><span className="stat-icon coin-icon">✦</span><span className="stat-label">YOUR POINTS</span><span className="stat-arrow">↗</span></div><div className="stat-value">{(user?.points ?? 0).toLocaleString()}<small> pts</small></div><div className="stat-sub">A little progress adds up.</div><button className="daily-sync" onClick={handleSyncPoints} disabled={syncBusy || syncSeconds > 0}>{syncBusy ? 'Saving snapshot…' : syncSeconds > 0 ? `Sync again in ${syncClock(syncSeconds)}` : 'Save today’s snapshot'}<span>{syncSeconds > 0 ? '24H' : 'SYNC'}</span></button></article>
      <article className="stat-card streak-card"><div className="stat-head"><span className="stat-icon flame-icon">✦</span><span className="stat-label">CURRENT STREAK</span><span className="stat-arrow">↗</span></div><div className="stat-value">{user?.streak ?? 0}<small> days</small></div><div className="stat-sub">Show up again tomorrow.</div></article>
    </section>

    {failure && <div className="alert" role="alert">{failure}<button onClick={() => setFailure('')} aria-label="Dismiss error">×</button></div>}
    {notice && <div className="toast" role="status">✓ &nbsp; {notice}</div>}

    <section className="activity-section">
      <div className="section-heading"><div><span className="eyebrow">YOUR JOURNEY</span><h2>Small wins, daily.</h2></div><div className="tab-switch" role="tablist" aria-label="Your activity">
        {(['today', 'history', 'leaderboard'] as Screen[]).map((tab) => <button key={tab} className={screen === tab ? 'selected' : ''} onClick={() => setScreen(tab)} role="tab" aria-selected={screen === tab}>{tab === 'today' ? 'Today' : tab === 'history' ? 'History' : 'Ranks'}</button>)}
      </div></div>

      {screen === 'today' && <div className="activity-card today-card">
        <div className="activity-copy"><div className="activity-symbol glass-symbol"><DropIcon size={17} /></div><div><strong>Your water story</strong><span>Every refill is a step forward.</span></div></div>
        <div className="mini-glasses" aria-label={`${Math.min(10, Math.floor(dailyMl / 250))} of 10 glasses logged`}>
          {Array.from({ length: 10 }, (_, index) => <span key={index} className={dailyMl >= (index + 1) * 250 ? 'filled' : ''}><DropIcon size={12} /></span>)}
        </div>
        <div className="glasses-foot"><span>GLASSES LOGGED</span><strong>{Math.min(10, Math.floor(dailyMl / 250))}<small> / 10</small></strong></div>
      </div>}

      {screen === 'history' && <div className="list-card">
        {history.length ? history.slice(0, 8).map((item) => <div className="list-row" key={item.id}><div className="list-symbol"><DropIcon size={15} /></div><div className="list-info"><strong>Water refill</strong><span>{formatTime(item.created_at, user?.timezone ?? 'UTC')}</span></div><span className="list-amount">+{item.points} pts</span></div>) : <div className="empty-state">Your first refill will show up here.</div>}
      </div>}

      {screen === 'leaderboard' && <div className="list-card leaderboard-card">
        {leaders.slice(0, 8).map((leader, index) => <div className="list-row" key={`${leader.username ?? 'user'}-${index}`}><span className={`rank-number ${index < 3 ? 'top-rank' : ''}`}>{String(index + 1).padStart(2, '0')}</span><div className="leader-avatar">{leader.username?.[0]?.toUpperCase() ?? 'H'}</div><div className="list-info"><strong>{leader.username ? `@${leader.username}` : 'HTOWO member'}</strong><span>🔥 {leader.streak} day streak</span></div><span className="list-amount">{leader.points.toLocaleString()} pts</span></div>)}
        {!leaders.length && <div className="empty-state">Leaderboard is warming up. Check back soon.</div>}
      </div>}
    </section>

    <footer className="app-footer"><div className="footer-drop"><DropIcon size={14} /></div><span>STEADY IS STRONG. KEEP GOING.</span><span className="footer-version">HTOWO · 01</span></footer>
  </main>;
}
