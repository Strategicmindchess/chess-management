'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { forgotPassword } from '@/actions/auth/forgot-password';
import { resetPassword } from '@/actions/auth/reset-password';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { OTP_RESEND_COOLDOWN_MS } from '@/lib/constants';
import { OtpInput } from './otp-input';

const RESEND_WAIT_SECONDS = Math.round(OTP_RESEND_COOLDOWN_MS / 1000);

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const requestedEmail = searchParams.get('email') ?? '';
  const [email, setEmail] = useState(requestedEmail);
  /** The address the last code was requested for. */
  const [sentTo, setSentTo] = useState(requestedEmail);
  /** Seconds until another code can be requested. */
  const [resendIn, setResendIn] = useState(requestedEmail ? RESEND_WAIT_SECONDS : 0);
  const [isResending, setIsResending] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function handleResend() {
    setError(null);
    setIsResending(true);
    try {
      const result = await forgotPassword({ email });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setCode('');
      setSentTo(email.trim());
      setResendIn(RESEND_WAIT_SECONDS);
    } catch {
      setError('Could not send the code. Please try again.');
    } finally {
      setIsResending(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    const result = await resetPassword({ email, code, password });
    setIsSubmitting(false);
    if (result?.error) setError(result.error);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {sentTo && (
        <Alert variant="info">
          If <span className="break-all font-semibold">{sentTo}</span> is the email on your SMC account, a code is on its way to
          that inbox. It can take a minute — check the Spam folder too, and use the newest code. Nothing there? You may have
          joined with a different email; ask SMC which one is on your account.
        </Alert>
      )}
      <div>
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
        />
      </div>
      <div>
        <Label>6-digit code</Label>
        <OtpInput value={code} onChange={setCode} disabled={isSubmitting} />
        <div className="mt-2 text-right text-sm">
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || isSubmitting || resendIn > 0 || !email.trim()}
            className="font-medium text-brand-600 hover:underline disabled:opacity-50 disabled:no-underline"
          >
            {isResending ? 'Sending…' : resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </button>
        </div>
      </div>
      <div>
        <Label htmlFor="password">New password <span className="text-red-500 ml-0.5">*</span></Label>
        <PasswordInput
          id="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="At least 8 characters"
          required
        />
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Button
        type="submit"
        variant="gradient"
        className="w-full"
        disabled={isSubmitting || code.length !== 6}
      >
        {isSubmitting ? 'Resetting…' : 'Reset password'}
      </Button>
    </form>
  );
}

