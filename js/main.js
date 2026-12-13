import { signInWithGoogle, getCurrentSession } from './auth/auth.js';
import { isSupabaseConfigured, supabase } from './config/supabase.js';
import { getMyProfile } from './services/profile-service.js';

const button = document.querySelector('#google-sign-in');
const status = document.querySelector('#auth-status');
const year = document.querySelector('#year');
if (year) year.textContent = String(new Date().getFullYear());

if (button && status) {
  if (!isSupabaseConfigured) {
    status.textContent = 'Google sign-in setup is required before accounts can be created.';
    button.title = 'Configure the Supabase URL and publishable anon key to enable sign-in.';
  }

  button.addEventListener('click', async () => {
    status.classList.remove('is-error');
    status.textContent = 'Connecting securely to Google…';
    button.disabled = true;
    try {
      await signInWithGoogle();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Sign-in could not be started. Please try again.';
      status.classList.add('is-error');
      button.disabled = false;
    }
  });

  if (supabase) {
    getCurrentSession().then((session) => {
      if (session) {
        getMyProfile().then((profile) => {
          window.location.replace(profile?.account_status === 'active' ? '/app.html' : '/onboarding.html');
        }).catch(() => { window.location.replace('/onboarding.html'); });
      }
    }).catch(() => {
      status.textContent = 'Your session could not be checked. You can try signing in again.';
      status.classList.add('is-error');
    });
  }
}
