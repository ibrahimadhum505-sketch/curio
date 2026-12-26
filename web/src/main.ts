import { supabase } from './lib/supabase';

declare global {
  interface Window {
    __CURIO_ENV__?: {
      supabaseUrl?: string;
      supabaseAnonKey?: string;
    };
    __CURIO_REALTIME_ACTIVE__?: boolean;
  }
}

window.__CURIO_ENV__ = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
};

if (supabase) {
  supabase
    .channel('curio-lookout-live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notes' },
      (payload) => {
        window.dispatchEvent(new CustomEvent('curio:remote-insert', { detail: payload.new }));
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'notes' },
      (payload) => {
        window.dispatchEvent(new CustomEvent('curio:remote-update', { detail: payload.new }));
      }
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'notes' },
      (payload) => {
        window.dispatchEvent(new CustomEvent('curio:remote-delete', { detail: payload.old }));
      }
    )
    .subscribe((status) => {
      window.__CURIO_REALTIME_ACTIVE__ = status === 'SUBSCRIBED';
    });
}

function loadClassicScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(script);
  });
}

// Load Wikipedia, NHS/MedlinePlus & OpenStax helpers first, then the exact Curio app script.
loadClassicScript('/wikipedia.js')
  .then(() => loadClassicScript('/nhs.js'))
  .then(() => loadClassicScript('/openstax.js'))
  .then(() => loadClassicScript('/app.js'))
  .catch((err) => console.error('[Curio] Boot error:', err));
