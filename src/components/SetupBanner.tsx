import { Database } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

export function SetupBanner() {
  if (isSupabaseConfigured) return null;

  return (
    <div className="border-b border-amber-900/40 bg-amber-950/20 px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
          <Database className="h-4 w-4" />
        </div>
        <div className="min-w-0 text-xs leading-relaxed text-amber-100/90">
          <p className="font-medium text-amber-200">Connect Supabase to go live</p>
          <p className="mt-0.5 text-amber-200/75">
            Run <code className="rounded bg-black/40 px-1 py-0.5 text-amber-100">supabase/schema.sql</code> in
            your Supabase SQL Editor, then paste{' '}
            <code className="rounded bg-black/40 px-1 py-0.5 text-amber-100">VITE_SUPABASE_URL</code> and{' '}
            <code className="rounded bg-black/40 px-1 py-0.5 text-amber-100">VITE_SUPABASE_ANON_KEY</code> into{' '}
            <code className="rounded bg-black/40 px-1 py-0.5 text-amber-100">.env</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
