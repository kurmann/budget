// Supabase Auth WebAuthn contract. Only this HTTPS origin may request a credential.
export const RP = 'finanzen.kurmann.swiss';
export const ORIGIN = 'https://' + RP;

function decode(value) {
  const data = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(data), c => c.charCodeAt(0));
}
function encode(value) {
  const bytes = new Uint8Array(value);
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function optionsFor(options, register) {
  if ((register ? options.rp?.id : options.rpId) !== RP || !options.challenge) throw new Error('Falsche Passkey-Domain oder fehlende Anfrage.');
  const result = { ...options, challenge: decode(options.challenge) };
  for (const key of ['allowCredentials', 'excludeCredentials']) {
    if (options[key]) result[key] = options[key].map(item => ({ ...item, id: decode(item.id) }));
  }
  if (register) {
    result.user = { ...options.user, id: decode(options.user.id) };
    result.authenticatorSelection = { ...options.authenticatorSelection, residentKey: 'required', requireResidentKey: true, userVerification: 'required' };
  } else result.userVerification = 'required';
  return result;
}

function serialize(credential) {
  if (credential.toJSON) return credential.toJSON();
  const r = credential.response;
  const response = { clientDataJSON: encode(r.clientDataJSON) };
  if (r.attestationObject) {
    response.attestationObject = encode(r.attestationObject);
    response.transports = r.getTransports?.();
  } else {
    response.authenticatorData = encode(r.authenticatorData);
    response.signature = encode(r.signature);
    response.userHandle = r.userHandle ? encode(r.userHandle) : null;
  }
  return { id: credential.id, rawId: encode(credential.rawId), type: credential.type, response,
    authenticatorAttachment: credential.authenticatorAttachment, clientExtensionResults: credential.getClientExtensionResults() };
}

export async function credentialFor(options, register = false) {
  if (location.origin !== ORIGIN || window.top !== window || !navigator.credentials || !window.PublicKeyCredential) {
    throw new Error('Öffne https://finanzen.kurmann.swiss direkt in Safari oder einem Browser mit Passkeys.');
  }
  const publicKey = optionsFor(options, register);
  try {
    const credential = register ? await navigator.credentials.create({ publicKey }) : await navigator.credentials.get({ publicKey });
    if (!credential) throw new Error('Kein Passkey gewählt.');
    return serialize(credential);
  } catch (error) {
    if (error.name === 'NotAllowedError' || error.name === 'AbortError') throw new Error('Abgebrochen oder kein passender Passkey verfügbar.');
    throw error;
  }
}

// Only a short-lived WebAuthn assertion travels back to the initiating system session.
// The Supabase challenge ID stays in the Mac app. No access or refresh token in URLs.
export async function confirmMac(params) {
  const state = params.get('state');
  const challenge = params.get('challenge');
  if (!/^[0-9a-f-]{36}$/i.test(state ?? '') || !/^[\w-]{20,256}$/.test(challenge ?? '')) throw new Error('Ungültige Mac-Anfrage.');
  const credential = await credentialFor({ rpId: RP, challenge });
  location.assign('swiss.kurmann.finanzwerkstatt.auth://passkey/' + '#' + new URLSearchParams({ state, assertion: JSON.stringify(credential) }));
}
