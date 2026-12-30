"use client";

import { useActionState, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { login, type LoginActionState } from "@/actions/auth/login";
import { GoogleButton } from "./google-button";
import s from "./login-screen.module.css";

const initialState: LoginActionState = {};

/** On laptops, shrinks both columns just enough to fit the screen without scrolling. */
const FIT = `(function(){var f=window.__smcLoginFit=function(){document.querySelectorAll('[data-fit]').forEach(function(e){e.style.zoom='';if(innerWidth<901)return;var room=e.parentElement.clientHeight-Number(e.dataset.fit);if(e.offsetHeight>room)e.style.zoom=room/e.offsetHeight})};f()})()`;
const fit = () => (window as unknown as { __smcLoginFit?: () => void }).__smcLoginFit?.();

/** `google`: show "Continue with Google" (only when it is set up on the server). */
export function LoginScreen({ google = false, className = "" }: { google?: boolean; className?: string }) {
  const [state, formAction, pending] = useActionState(login, initialState);
  const [show, setShow] = useState(false);

  useEffect(() => {
    window.addEventListener("resize", fit);
    void document.fonts?.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  // An error message makes the form taller.
  useEffect(fit, [state]);

  return (
    <div className={`${s.root} ${className}`}>
      <header className={s.top}>
        <div className={s.brand}>
          <Image src="/smc-logo.png" alt="SMC logo" width={456} height={220} priority />
          <div>
            <span>Strategic Mind Chess</span>
            <small>LET&apos;S CHESSMATE</small>
          </div>
        </div>
      </header>

      <main className={s.page}>
        <section className={s.visual}>
          <div className={s.grain} />
          <div />
          <div className={s["visual-copy"]} data-fit="64" suppressHydrationWarning>
            <div className={s.eyebrow}>
              <i /> YOUR NEXT MOVE STARTS HERE
            </div>
            <h1>
              Think ahead.
              <br />
              <em>Play smarter.</em>
            </h1>
            <p>One place for your classes, progress and the next move in your chess journey.</p>
            <div className={s.stage} aria-hidden="true">
              <div className={s.orbit}>
                <i className={s["orb-dot"]} />
              </div>
              <div className={`${s.orbit} ${s.two}`}>
                <i className={`${s["orb-dot"]} ${s.d2}`} />
              </div>
              <div className={`${s.orbit} ${s.three}`} />
              <svg className={s.pawn} viewBox="0 0 100 165">
                <defs>
                  <linearGradient id="smc-login-knight" x1="0" x2="1">
                    <stop stopColor="#4a2a16" />
                    <stop offset=".35" stopColor="#b98a62" />
                    <stop offset=".65" stopColor="#7b4a2a" />
                    <stop offset="1" stopColor="#3c2010" />
                  </linearGradient>
                </defs>
                <g fill="url(#smc-login-knight)">
                  <path d="M22 128C8 104 9 66 23 46C29 37 36 32 43 29L47 8C54 13 58 20 59 27C70 31 77 40 82 50L95 70C98 76 96 83 90 87C85 91 80 89 77 84C70 79 63 76 54 74C53 82 57 88 64 96C74 107 78 116 76 128Z" />
                  <rect x="17" y="126" width="65" height="11" rx="5" />
                  <path d="M15 137H85Q94 146 94 156H6Q6 146 15 137Z" />
                </g>
                <circle cx="63" cy="45" r="3.6" fill="#f8f1e4" />
                <path d="M40 37C27 50 21 72 25 100" fill="none" stroke="#f8f1e4" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
              </svg>
              <div className={`${s["mini-piece"]} ${s.rook}`} />
              <div className={`${s["mini-piece"]} ${s.king}`} />
              <div className={`${s.spark} ${s.s1}`}>✧</div>
              <div className={`${s.spark} ${s.s2}`}>✦</div>
            </div>
          </div>
          <div className={s["visual-foot"]}>
            <span>PLAYER PORTAL</span>
            <span>STRATEGY IN EVERY MOVE</span>
          </div>
        </section>

        <section className={s["login-side"]}>
          <div className={s.ring} aria-hidden="true" />
          <div className={`${s.ring} ${s.two}`} aria-hidden="true" />
          <div className={`${s["mini-piece"]} ${s.rook}`} aria-hidden="true" />
          <div className={`${s["mini-piece"]} ${s.king}`} aria-hidden="true" />
          <div className={s["login-wrap"]} data-fit="28" suppressHydrationWarning>
            <div className={s.welcome}>
              <div className={s.eyebrow}>
                <i /> Welcome to your space
              </div>
              <h2>
                Welcome <em>back.</em>
              </h2>
              <p>Sign in to continue your chess journey.</p>
            </div>

            <div className={s["form-card"]}>
              {google && (
                <>
                  <div className={s.google}>
                    <GoogleButton />
                  </div>
                  <div className={`${s.divider} ${s.or}`}>OR</div>
                </>
              )}
              <form action={formAction}>
                <div className={s.field}>
                  <div className={s["field-head"]}>
                    <label htmlFor="email">Email address</label>
                  </div>
                  <input id="email" className={s.email} name="email" type="email" placeholder="you@example.com" autoComplete="username" defaultValue={state.email} required />
                </div>
                <div className={s.field}>
                  <div className={s["field-head"]}>
                    <label htmlFor="password">Password</label>
                    <Link href="/forgot-password">Forgot password?</Link>
                  </div>
                  <div className={s["password-wrap"]}>
                    <input id="password" className={s.password} name="password" type={show ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" required />
                    <button className={s.eye} type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                        <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" />
                        <circle cx="12" cy="12" r="2.7" />
                        {show && <path d="M4 20 20 4" />}
                      </svg>
                    </button>
                  </div>
                </div>
                <div className={s.options}>
                  <label className={s.remember}>
                    <input type="checkbox" name="remember" defaultChecked /> Remember me
                  </label>
                  <span className={s.safe}>Secure sign in</span>
                </div>
                {state.error && (
                  <p className={s.error} role="alert">
                    {state.error}
                  </p>
                )}
                <button className={s.submit} type="submit" disabled={pending}>
                  {pending ? (
                    "Signing in…"
                  ) : (
                    <>
                      Sign in <span aria-hidden="true">↗</span>
                    </>
                  )}
                </button>
              </form>
              <div className={s.divider}>NEW TO SMC?</div>
              <div className={s.signup}>
                Don&apos;t have an account? <Link href="/signup">Create an account</Link>
              </div>
              <nav className={s.legal} aria-label="Legal">
                <Link href="/privacy-policy">Privacy Policy</Link>
                <Link href="/terms">Terms of Service</Link>
              </nav>
            </div>
            <div className={s.secure}>
              <span>✦</span> &nbsp; YOUR GAME. YOUR GROWTH. YOUR SMC.
            </div>
          </div>
        </section>
      </main>
      <script dangerouslySetInnerHTML={{ __html: FIT }} />
    </div>
  );
}
