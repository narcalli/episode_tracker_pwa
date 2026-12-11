import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';
import { AuthShell, ErrorNote, primaryButton, secondaryButton } from './AuthShell';

const OTP_LENGTH = 4;

const minutes = (seconds: number) => {
  const m = Math.ceil(seconds / 60);
  return `${m} minute${m === 1 ? '' : 's'}`;
};

/** Why the link itself can't be used. Null for an error that trying again can fix. */
function deadLink(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  if (e.code === 'LINK_INVALID') return "This link doesn't work. Please check that you opened the whole link.";
  if (e.code === 'LINK_CLOSED') return 'This care journey has been closed, so the link no longer works. Please contact the care desk if you need help.';
  if (e.code === 'LINK_UNAVAILABLE' || e.code === 'NOT_ALLOWED') return "We can't sign you in from this link. Please contact the care desk.";
  return null;
}

function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (e.code === 'OTP_INVALID') {
    const left = Number(e.body.attemptsLeft);
    return `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`;
  }
  if (e.code === 'EXPIRED') return 'This code has expired. Ask for a new one.';
  if (e.code === 'TOO_SOON') return `Please wait ${e.body.retryAfterSeconds} seconds before asking for another code.`;
  if (e.code === 'LOCKED') return `Too many wrong codes. Try again in ${minutes(Number(e.body.retryAfterSeconds))}.`;
  if (e.code === 'RATE_LIMITED') return 'Too many sign-in attempts from this network. Wait a minute and try again.';
  if (e.code === 'NETWORK') return 'You seem to be offline. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

/**
 * A patient opened their permanent tracker link (/t/<code>). A one-time code goes to their WhatsApp at once, and entering
 * it opens the tracker. The number is fixed by the link; only its last 4 digits are shown.
 */
export const LinkScreen: React.FC = () => {
  const { sendLinkCode, verifyLinkCode, leaveLink } = useAuth();
  const [last4, setLast4] = useState<string | null>(null);
  const [dead, setDead] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  async function send(auto = false) {
    setBusy(true);
    setError(null);
    try {
      const r = await sendLinkCode();
      setLast4(r.mobileLast4);
      setResendIn(r.resendAfterSeconds);
      setCode('');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TOO_SOON' && typeof e.body.mobileLast4 === 'string') {
        // A code went out moments ago (the link was opened twice): it still works, so ask for it.
        setLast4(e.body.mobileLast4);
        setResendIn(Number(e.body.retryAfterSeconds));
        if (auto) return;
      }
      const why = deadLink(e);
      if (why) setDead(why);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  // Sent once when the link is opened, even when React runs effects twice in development.
  const sentOnOpen = useRef(false);
  useEffect(() => {
    if (sentOnOpen.current) return;
    sentOnOpen.current = true;
    void send(true);
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (last4) codeRef.current?.focus();
  }, [last4]);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      // On success the session changes and this screen is replaced.
      await verifyLinkCode(code);
    } catch (e) {
      const why = deadLink(e);
      if (why) setDead(why);
      else setError(errorText(e));
      setCode('');
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  if (dead) {
    return (
      <AuthShell>
        <h1 className="text-2xl font-extrabold leading-tight">Link not available</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">{dead}</p>
        <button type="button" className={`${secondaryButton} mt-6`} onClick={leaveLink}>
          Sign in with mobile number
        </button>
      </AuthShell>
    );
  }

  if (!last4) {
    return (
      <AuthShell>
        <h1 className="text-2xl font-extrabold leading-tight">Opening your tracker</h1>
        {error ? (
          <>
            <ErrorNote text={error} />
            <button type="button" className={`${primaryButton} mt-6`} disabled={busy} onClick={() => void send()}>
              Try again
            </button>
          </>
        ) : (
          <p role="status" className="mt-2 text-sm leading-relaxed text-slate-500">Sending a code to your WhatsApp…</p>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === OTP_LENGTH) void verify();
        }}
      >
        <h1 className="text-2xl font-extrabold leading-tight">Enter the code</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          To confirm it&apos;s you, we sent a {OTP_LENGTH}-digit code on WhatsApp to the number ending <strong>{last4}</strong>.
        </p>

        <label htmlFor="code" className="mt-6 block text-sm font-semibold">
          One-time code
        </label>
        <input
          id="code"
          ref={codeRef}
          className="mt-2 w-full min-h-[50px] rounded-xl border border-slate-300 bg-surface px-4 text-center text-2xl tracking-[0.6em] outline-none focus:border-theme-primary focus:ring-2 focus:ring-theme-primary/20"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="••••"
          maxLength={OTP_LENGTH}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />

        {error && <ErrorNote text={error} />}

        <button className={`${primaryButton} mt-6`} disabled={busy || code.length !== OTP_LENGTH}>
          {busy ? 'Checking…' : 'Verify and sign in'}
        </button>
        <button type="button" className={`${secondaryButton} mt-3 inline-flex items-center justify-center space-x-2`} disabled={busy || resendIn > 0} onClick={() => void send()}>
          <Clock className="w-4 h-4" />
          <span>{resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}</span>
        </button>
      </form>
    </AuthShell>
  );
};
