const generic = 'If this address belongs to a Mother account, check your inbox for a secure sign-in link.';

function validConfig(config) {
  return config?.enabled === true &&
    config.supabaseUrl === 'https://nilvxwqeeyibdegnkvpb.supabase.co' &&
    typeof config.publishableKey === 'string' &&
    /^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(config.publishableKey);
}

export function takeSession(location, history) {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (!params.has('access_token')) return null;
  history.replaceState(null, '', location.pathname);
  return params.get('type') === 'magiclink' ? params.get('access_token') : null;
}

export async function sendLink(email, config, fetcher = fetch) {
  if (!validConfig(config) || typeof email !== 'string' || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return generic;
  const url = new URL('/auth/v1/otp', config.supabaseUrl);
  url.searchParams.set('redirect_to', 'https://mother-pregnancytracker.github.io/delete-account.html');
  try {
    await fetcher(url, {method:'POST', redirect:'error', cache:'no-store', credentials:'omit',
      referrerPolicy:'no-referrer', headers:{apikey:config.publishableKey,'content-type':'application/json'},
      body:JSON.stringify({email:email.trim(),create_user:false})});
  } catch (_) {}
  return generic;
}

// Called only after a separate, explicit confirmation. The server verifies
// ownership and recent authentication again; no account ID is accepted.
export async function confirmDeletion(token, config, fetcher = fetch) {
  if (!validConfig(config) || typeof token !== 'string' || !token) return false;
  const headers = {apikey:config.publishableKey,authorization:'Bearer '+token,'content-type':'application/json'};
  const options = {headers,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'};
  try {
    const identity = await fetcher(config.supabaseUrl+'/auth/v1/user', options);
    if (!identity.ok) return false;
    const response = await fetcher(config.supabaseUrl+'/rest/v1/rpc/request_foundation_deletion',
      {...options,method:'POST',body:'{}'});
    if (!response.ok) return false;
    const result = await response.json();
    return result?.requested === true && result?.deleted === false &&
      typeof result.request_id === 'string' && /^[0-9a-f-]{36}$/i.test(result.request_id);
  } catch (_) { return false; }
  finally {
    try { await fetcher(config.supabaseUrl+'/auth/v1/logout?scope=local',{...options,method:'POST'}); }
    catch (_) {}
  }
}

export function initialize(doc, win, config, fetcher = fetch) {
  const token = takeSession(win.location, win.history);
  const form = doc.getElementById('delete-request-form');
  const notice = doc.getElementById('delete-intake-notice');
  const submit = doc.getElementById('delete-request-submit');
  const confirm = doc.getElementById('delete-request-confirm');
  const cancel = doc.getElementById('delete-request-cancel');
  if (!form || !notice || !submit || !confirm || !cancel || !validConfig(config)) return;
  let session = token;
  submit.disabled = false;
  notice.textContent = 'Request a secure email link to verify your account.';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (doc.getElementById('delete-request-website')?.value) return;
    submit.disabled = true;
    notice.textContent = await sendLink(doc.getElementById('delete-request-email').value, config, fetcher);
    submit.disabled = false;
  });
  if (!session) return;
  notice.textContent = 'Identity link received. Confirm below to request deletion of your account and associated data.';
  confirm.hidden = false;
  cancel.hidden = false;
  confirm.addEventListener('click', async () => {
    if (!session) return;
    const current = session; session = null;
    confirm.disabled = true; cancel.disabled = true;
    const ok = await confirmDeletion(current, config, fetcher);
    notice.textContent = ok ? 'Deletion request recorded. Processing is not yet complete.' :
      'The request could not be confirmed. Contact support for assistance.';
  });
  cancel.addEventListener('click', async () => {
    const current = session; session = null;
    confirm.disabled = true; cancel.disabled = true;
    notice.textContent = 'No deletion request was submitted.';
    if (!current) return;
    try {
      await fetcher(config.supabaseUrl+'/auth/v1/logout?scope=local',{method:'POST',redirect:'error',
        headers:{apikey:config.publishableKey,authorization:'Bearer '+current},
        credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
    } catch (_) {}
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined')
  initialize(document, window, window.MOTHER_DELETE_ACCOUNT_CONFIG);
