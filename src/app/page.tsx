'use client';

import { useState, useEffect, FormEvent } from 'react';
import { supabase } from '@/lib/supabaseClient';

type Specs = {
  manufacturer: string | null;
  model: string | null;
  year: string | null;
  category: string | null;
  power_supply: string | null;
  dimensions: string | null;
  weight: string | null;
  capacity: string | null;
  included_accessories: string | null;
  condition_notes: string | null;
  other_key_specs: string | null;
  sourceFileName?: string;
  rawExtractedTextSample?: string;
};

type ApiResult = {
  specs: Specs;
  listingDescription: string;
};

export default function HomePage() {
  // AUTH STATE
  const [user, setUser] = useState<any>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // APP STATE
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ApiResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [usageCount, setUsageCount] = useState<number | null>(null);
  const USAGE_LIMIT = 10; // must match your API limit


  // On mount, check existing session
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      setUser(data.user ?? null);
    })();
  }, []);
  
  useEffect(() => {
    async function fetchUsage() {
      if (!user?.id) {
        setUsageCount(null);
        return;
      }

      const since = new Date();
      since.setHours(since.getHours() - 24);

      const { count, error } = await supabase
        .from('usage_events')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .gte('created_at', since.toISOString());

      if (error) {
        console.error('Error fetching usage:', error);
        setUsageCount(null);
      } else {
        setUsageCount(count ?? 0);
      }
    }

    fetchUsage();
  }, [user]);


  async function handleSignUp(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: authEmail,
        password: authPassword,
      });
      if (error) throw error;
      setUser(data.user);
    } catch (err: any) {
      console.error(err);
      setAuthError(err.message || 'Sign up failed');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogIn(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: authPassword,
      });
      if (error) throw error;
      setUser(data.user);
    } catch (err: any) {
      console.error(err);
      setAuthError(err.message || 'Log in failed');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogOut() {
    await supabase.auth.signOut();
    setUser(null);
    setResult(null);
    setFile(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setCopied(false);

    if (!file) {
      setError('Please choose a file first.');
      return;
    }

    try {
      setIsLoading(true);

      const formData = new FormData();
      formData.append('file', file);
      if (user?.id) {
        formData.append('userId', user.id);
      }

      const res = await fetch('/api/process', {
  method: 'POST',
  body: formData,
});

const data = await res.json();

if (!res.ok) {
  if (res.status === 429) {
    // daily limit hit; just show message
    setError(data.error || 'You have reached your daily limit of free runs.');
    return;
  }

  throw new Error(data.error || 'Request failed');
}

setResult(data);

// increment usage locally so UI feels responsive
setUsageCount((prev) => (prev ?? 0) + 1);

    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopy() {
    if (!result?.listingDescription) return;
    await navigator.clipboard.writeText(result.listingDescription);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const specsEntries =
    result?.specs
      ? Object.entries(result.specs).filter(
          ([key, value]) =>
            value &&
            value !== '' &&
            key !== 'rawExtractedTextSample' &&
            key !== 'sourceFileName',
        )
      : [];

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-950">
      <div className="w-full max-w-3xl space-y-6 text-slate-50">
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold">
            SpecSheet AI <span className="text-sky-400 text-base font-normal">prototype</span>
          </h1>
            {user && (
              <div className="flex flex-col items-end gap-1 text-xs">
                <span className="text-slate-400">{user.email}</span>
                {usageCount !== null && (
                  <span className="text-slate-400">
                    {usageCount} / {USAGE_LIMIT} runs used (last 24h)
                  </span>
                )}
                <button
                  onClick={handleLogOut}
                  className="border border-slate-600 rounded px-2 py-1 hover:bg-slate-800"
                >
                  Log out
                </button>
              </div>
            )}
          </div>


        {!user && (
          <section className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-3">
            <h2 className="text-lg font-semibold">Sign up / Log in</h2>
            <p className="text-xs text-slate-400">
              Create an account to use SpecSheet AI. Use the same email/password to log back in later.
            </p>
            <form className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Email</label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Password</label>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-sm"
                />
              </div>

              {authError && (
                <div className="text-xs text-red-300">
                  {authError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  disabled={authLoading}
                  onClick={handleSignUp}
                  className="flex-1 bg-sky-500 hover:bg-sky-600 text-white rounded-md py-2 text-xs font-medium disabled:opacity-50"
                >
                  {authLoading ? 'Please wait…' : 'Sign up'}
                </button>
                <button
                  disabled={authLoading}
                  onClick={handleLogIn}
                  className="flex-1 bg-slate-800 hover:bg-slate-700 text-white rounded-md py-2 text-xs font-medium disabled:opacity-50"
                >
                  {authLoading ? 'Please wait…' : 'Log in'}
                </button>
              </div>
            </form>
          </section>
        )}

        {user && (
          <>
            <p className="text-center text-slate-300 text-sm">
              Upload an equipment manual or datasheet PDF. The backend reads the text and uses AI to
              extract key specs and generate a marketplace-style listing.
            </p>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 bg-slate-900 p-4 rounded-xl border border-slate-700"
            >
              <div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    setResult(null);
                    setError(null);
                  }}
                  className="w-full text-sm text-slate-200"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Recommended: PDFs/manuals with clear text. Some exotic PDF formats may not be supported yet.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading || !file}
                className="w-full bg-sky-500 hover:bg-sky-600 text-white rounded-md py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Processing…' : 'Upload & Generate Specs'}
              </button>
            </form>

            {error && (
              <div className="bg-red-900/40 border border-red-500 text-red-200 text-sm p-3 rounded-md">
                <div className="font-semibold mb-1">Error</div>
                <div>{error}</div>
              </div>
            )}

            {result && (
              <div className="space-y-6">
                {/* Specs section */}
                <section className="bg-slate-900 border border-slate-700 rounded-xl p-4">
                  <div className="flex justify-between items-center mb-3">
                    <h2 className="text-lg font-semibold">Extracted Specifications</h2>
                    {result.specs.sourceFileName && (
                      <span className="text-xs text-slate-400">
                        From: {result.specs.sourceFileName}
                      </span>
                    )}
                  </div>

                  {specsEntries.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      No structured specs could be extracted from this document.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm border-collapse">
                        <tbody>
                          {specsEntries.map(([key, value]) => (
                            <tr key={key} className="border-b border-slate-800 last:border-b-0">
                              <td className="py-1 pr-3 align-top text-slate-400 capitalize">
                                {key.replace(/_/g, ' ')}
                              </td>
                              <td className="py-1 text-slate-100">{String(value)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {result.specs.rawExtractedTextSample && (
                    <details className="mt-4">
                      <summary className="text-xs text-sky-400 cursor-pointer">
                        Show raw extracted text sample
                      </summary>
                      <pre className="mt-2 bg-slate-950 text-slate-200 p-2 rounded text-[11px] max-h-48 overflow-auto whitespace-pre-wrap">
                        {result.specs.rawExtractedTextSample}
                      </pre>
                    </details>
                  )}
                </section>

                {/* Listing section */}
                <section className="bg-slate-900 border border-slate-700 rounded-xl p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <h2 className="text-lg font-semibold">Generated Listing</h2>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="text-xs px-2 py-1 rounded border border-slate-600 hover:bg-slate-800"
                    >
                      {copied ? 'Copied!' : 'Copy text'}
                    </button>
                  </div>
                  <textarea
                    className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-sm text-slate-100"
                    rows={8}
                    value={result.listingDescription}
                    readOnly
                  />
                </section>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}