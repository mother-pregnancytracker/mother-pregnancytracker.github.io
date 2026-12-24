const genericRequestMessage =
  'If this email matches a Mother account and email delivery is available, a secure sign-in link has been requested. Check your inbox and spam folder. This message does not confirm account existence or deletion.';

function validEmail(value) {
  return typeof value === 'string' &&
    value.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function validConfig(config) {
  try {
    const url = new URL(config?.supabaseUrl);
    return url.protocol === 'https:' &&
      url.hostname === 'nilvxwqeeyibdegnkvpb.supabase.co' &&
      typeof config?.publishableKey === 'string' &&
      config.publishableKey.startsWith('sb_publishable_');
  } catch (_) {
    return false;
  }
}

function validRedirect(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.origin === 'https://mother-pregnancytracker.github.io' &&
      url.pathname === '/delete-account.html' &&
      !url.search && !url.hash;
  } catch (_) { return false; }
}
export async function requestDeletionMagicLink(
  { email, honeypot = '', config, fetcher = fetch, redirectTo },
) {
  if (honeypot || !validEmail(email)) return { message: genericRequestMessage };
  if (!config?.enabled || !validConfig(config) || !validRedirect(redirectTo)) {
    return { message: genericRequestMessage, unavailable: true };
  }
  const url = new URL('/auth/v1/otp', config.supabaseUrl);
  url.searchParams.set('redirect_to', redirectTo);
  try {
    await fetcher(url.toString(), {
      method: 'POST',
      headers: {
        apikey: config.publishableKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: email.trim(),
        create_user: false,
      }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch (_) {
    // Keep account existence, rate-limit and mail-delivery outcomes indistinct.
  }
  return { message: genericRequestMessage };
}

export async function submitVerifiedDeletionRequest(
  { accessToken, config, fetcher = fetch },
) {
  if (!accessToken || !config?.enabled || !validConfig(config)) {
    return { requested: false, deleted: false };
  }
  const headers = {
    apikey: config.publishableKey,
    authorization: 'Bearer ' + accessToken,
    'content-type': 'application/json',
  };
  try {
    const identity = await fetcher(config.supabaseUrl + '/auth/v1/user', {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!identity.ok) return { requested: false, deleted: false };

    const response = await fetcher(
      config.supabaseUrl + '/functions/v1/delete-own-account',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirm: true, dispatch_only: true }),
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      },
    );
    if (!response.ok) return { requested: false, deleted: false };
    const result = await response.json();
    if (result?.requested !== true || result?.deleted !== false ||
        typeof result?.request_id !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(result.request_id)) {
      return { requested: false, deleted: false };
    }
    return { requested: true, deleted: false, requestId: result.request_id };
  } catch (_) {
    return { requested: false, deleted: false };
  } finally {
    try {
      await fetcher(config.supabaseUrl + '/auth/v1/logout?scope=local', {
        method: 'POST',
        headers,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch (_) {}
  }
}

function captureAndClearSession(windowObject) {
  const hash = windowObject.location.hash;
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  windowObject.history.replaceState(null, '', windowObject.location.pathname);
  if (params.get('type') !== 'magiclink') return null;
  return accessToken;
}

export function initializeDeletionPage(
  { documentObject, windowObject, config, fetcher = fetch },
) {
  const form = documentObject.getElementById('delete-request-form');
  const email = documentObject.getElementById('delete-request-email');
  const honeypot = documentObject.getElementById('delete-request-website');
  const submit = documentObject.getElementById('delete-request-submit');
  const notice = documentObject.getElementById('delete-intake-notice');
  const confirmation = documentObject.getElementById('delete-confirmation');
  const confirmButton = documentObject.getElementById('delete-confirm-button');
  if (!form || !email || !submit || !notice) return;

  const ready = Boolean(config?.enabled && validConfig(config));
  submit.disabled = !ready;
  if (ready) {
    notice.textContent =
      'The secure request form is available. A request is recorded only after you open the email sign-in link.';
  }

  let accessToken = captureAndClearSession(windowObject);
  if (accessToken && ready && confirmation && confirmButton) {
    confirmation.hidden = false;
    notice.textContent = 'Confirm below to request account deletion. Opening the link alone does not submit a request.';
    confirmButton.addEventListener('click', async () => {
      if (!accessToken) return;
      const token = accessToken;
      accessToken = null;
      confirmButton.disabled = true;
      const result = await submitVerifiedDeletionRequest({ accessToken: token, config, fetcher });
      notice.textContent = result.requested
        ? 'Your deletion request is recorded and processing has been requested. Completion may take additional time. Contact support if you need help.'
        : 'The request could not be confirmed. No deletion is reported. Request a new link or contact support.';
      confirmation.hidden = true;
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    const result = await requestDeletionMagicLink({
      email: email.value,
      honeypot: honeypot?.value ?? '',
      config,
      fetcher,
      redirectTo: windowObject.location.origin + windowObject.location.pathname,
    });
    notice.textContent = result.message;
    if (result.unavailable) {
      notice.textContent =
        'Online request intake is not active yet. No request has been submitted. For non-sensitive questions, contact mother.pregnancytracker@gmail.com.';
    }
    submit.disabled = !ready;
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initializeDeletionPage({
    documentObject: document,
    windowObject: window,
    config: window.MOTHER_DELETE_ACCOUNT_CONFIG,
  });
}

export const deletionPageMessages = Object.freeze({ genericRequestMessage });
