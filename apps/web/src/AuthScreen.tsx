import { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
} from 'firebase/auth';
import { firebaseAuth } from './firebase';

type Mode = 'signin' | 'signup';
const phoneAuthEnabled = import.meta.env.VITE_FIREBASE_PHONE_AUTH_ENABLED === 'true';

function readableAuthError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  const messages: Record<string, string> = {
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'That sign-in did not work. Check your details and try again.',
    'auth/email-already-in-use': 'An account already uses that email. Try signing in.',
    'auth/weak-password': 'Choose a password with at least 6 characters.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase yet.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before finishing.',
    'auth/popup-blocked': 'Allow popups for this site, then try Google sign-in again.',
    'auth/too-many-requests': 'Too many attempts. Wait a bit and try again.',
    'auth/network-request-failed': 'Check your internet connection and try again.',
    'auth/invalid-phone-number': 'Enter a valid phone number with country code, like +14155552671.',
    'auth/invalid-verification-code': 'That code did not match. Check the SMS and try again.',
    'auth/code-expired': 'That code has expired. Request a new one.',
    'auth/captcha-check-failed': 'Phone verification could not complete. Refresh and try again.',
  };
  return messages[code] ?? 'Sign-in could not complete. Please try again.';
}

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recaptchaContainer = useRef<HTMLDivElement>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => () => verifier.current?.clear(), []);

  const run = async (operation: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (issue) { setError(readableAuthError(issue)); }
    finally { setBusy(false); }
  };

  const submitEmail = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === 'signup' && password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    void run(() => mode === 'signup'
      ? createUserWithEmailAndPassword(firebaseAuth, email.trim(), password)
      : signInWithEmailAndPassword(firebaseAuth, email.trim(), password));
  };

  const signInGoogle = () => void run(() => signInWithPopup(firebaseAuth, new GoogleAuthProvider()));

  const sendCode = () => void run(async () => {
    if (!/^\+[1-9]\d{7,14}$/.test(phone.trim())) throw { code: 'auth/invalid-phone-number' };
    if (!recaptchaContainer.current) throw new Error('Phone verification is not ready.');
    verifier.current?.clear();
    verifier.current = new RecaptchaVerifier(firebaseAuth, recaptchaContainer.current, { size: 'normal' });
    const result = await signInWithPhoneNumber(firebaseAuth, phone.trim(), verifier.current);
    setConfirmation(result);
  });

  const verifyCode = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirmation) return;
    void run(() => confirmation.confirm(verificationCode.trim()));
  };

  return <main className="auth-page">
    <div className="auth-layout">
    <header className="auth-hero">

      <div className="auth-brand"><span className="auth-brand-mark">💧</span><span>HTOWO</span></div>
      <div className="auth-badges"><span>💧 Hydrate</span><span>🏆 Earn points</span><span>👥 Invite</span></div>
      <span className="eyebrow">YOUR DAILY WATER RITUAL</span>
      <h1>{confirmation ? 'Check your phone.' : mode === 'signup' ? 'Start your rhythm.' : 'Welcome back.'}</h1>
      <p className="auth-intro">{confirmation ? `Enter the verification code sent to ${phone}.` : 'Drink water daily, build your streak, and earn HTOWO points.'}</p>
    </header>
    <section className="auth-card">

      <div className="welcome-bonus">🎁 Invite bonus · +100 points</div>
      {confirmation ? <form className="auth-form" onSubmit={verifyCode}>
        <label htmlFor="verification-code">SMS verification code</label>
        <input id="verification-code" inputMode="numeric" autoComplete="one-time-code" value={verificationCode} onChange={(event) => setVerificationCode(event.target.value)} required />
        <button className="auth-primary" disabled={busy || verificationCode.trim().length < 4}>{busy ? 'Checking code…' : 'Verify and continue'}</button>
        <button className="auth-text-button" type="button" onClick={() => { setConfirmation(null); setVerificationCode(''); verifier.current?.clear(); verifier.current = null; }}>Use a different number</button>
      </form> : <>
        <div className="auth-mode-switch" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); }}>Create account</button>
          <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'active' : ''} onClick={() => { setMode('signin'); setError(''); }}>Sign in</button>
        </div>

        <form className="auth-form" onSubmit={submitEmail}>
          <label htmlFor="auth-email">Email</label>
          <input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <label htmlFor="auth-password">Password</label>
          <input id="auth-password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required />
          {mode === 'signup' && <>
            <label htmlFor="auth-confirm-password">Confirm password</label>
            <input id="auth-confirm-password" type="password" autoComplete="new-password" minLength={6} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          </>}
          <button className="auth-primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in with email'}</button>
        </form>

        <div className="auth-divider"><span />or<span /></div>
        <button className="auth-provider-button" type="button" onClick={signInGoogle} disabled={busy}><span className="google-g">G</span>Continue with Google</button>

        {phoneAuthEnabled ? <div className="auth-phone">
          <label htmlFor="auth-phone-number">Continue with phone</label>
          <div className="auth-phone-row"><input id="auth-phone-number" type="tel" autoComplete="tel" placeholder="+1 415 555 2671" value={phone} onChange={(event) => setPhone(event.target.value)} disabled={busy} /><button type="button" onClick={sendCode} disabled={busy || !phone.trim()}>{busy ? 'Sending…' : 'Send code'}</button></div>
          <p>Use international format. SMS rates may apply.</p>
          <div ref={recaptchaContainer} className="recaptcha-box" />
        </div> : <div className="auth-phone-disabled">Phone sign-in is paused to keep this project on Firebase’s free plan. SMS sign-in requires billing and is charged per message.</div>}
      </>}

      {error && <div className="auth-error" role="alert">{error}</div>}
      <div className="auth-privacy">Your account is secured by Firebase Authentication.</div>
    </section>
    </div>
  </main>;
}



