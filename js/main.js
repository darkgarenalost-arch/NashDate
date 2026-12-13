import { signInWithGoogle, getCurrentSession } from './auth/auth.js';
import { isSupabaseConfigured, supabase } from './config/supabase.js';
import { getMyProfile } from './services/profile-service.js';

const button = document.querySelector('#google-sign-in');
const status = document.querySelector('#auth-status');
const year = document.querySelector('#year');
if (year) year.textContent = String(new Date().getFullYear());

function signInErrorMessage(error) {
  const message = error instanceof Error ? error.message : '';
  const normalized = message.toLowerCase();
  if (normalized.includes('provider') && (normalized.includes('not enabled') || normalized.includes('unsupported'))) {
    return 'Google sign-in is not active yet. The site owner must enable Google in Supabase Auth before members can register.';
  }
  return message || 'Sign-in could not be started. Please try again.';
}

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
      status.textContent = signInErrorMessage(error);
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
