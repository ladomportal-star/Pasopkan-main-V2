import type { SupabaseClient } from '@supabase/supabase-js';

/** The sign-in library, in its own file: visitors who are not signed in do not wait for it. */
export const loadSupabase = (): Promise<SupabaseClient> =>
  import('./supabase').then((module) => module.supabase);
