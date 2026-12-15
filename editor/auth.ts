/**
 * Signs in with Amazon Cognito: authorization code with PKCE, as a public client. Passwords and authenticator codes
 * are typed on Cognito's page, never here. Tokens last as long as the tab.
 */
interface Config { clientId: string; login: string }
interface Tokens { access: string; refresh: string }

const KEY = "ha:edit";
const here = () => `${location.origin}/edit/`;
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));
const stored = <T>(key: string): T | null => JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;

async function exchange({ clientId, login }: Config, values: Record<string, string>, refresh = ""): Promise<string | null> {
  const response = await fetch(`${login}/oauth2/token`, { method: "POST", body: new URLSearchParams({ client_id: clientId, ...values }) });
  if (!response.ok) return null;
  const { access_token: access, refresh_token: next } = (await response.json()) as { access_token: string; refresh_token?: string };
  sessionStorage.setItem(KEY, JSON.stringify({ access, refresh: next ?? refresh } satisfies Tokens));
  return access;
}

/** True when signed in. Otherwise the browser is already leaving for the sign-in page. */
export async function signIn(config: Config): Promise<boolean> {
  const query = new URLSearchParams(location.search);
  const code = query.get("code");
  if (code || query.has("error")) {
    const sent = stored<{ state: string; verifier: string }>(`${KEY}:sent`);
    sessionStorage.removeItem(`${KEY}:sent`);
    history.replaceState(null, "", here());
    if (!code || !sent || query.get("state") !== sent.state) throw new Error("Sign-in didn’t finish.");
    if (!(await exchange(config, { grant_type: "authorization_code", code, code_verifier: sent.verifier, redirect_uri: here() }))) throw new Error("Sign-in didn’t finish.");
    return true;
  }
  if (stored<Tokens>(KEY)) return true;
  const [state, verifier] = [random(), random()];
  sessionStorage.setItem(`${KEY}:sent`, JSON.stringify({ state, verifier }));
  const challenge = base64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  location.assign(`${config.login}/oauth2/authorize?${new URLSearchParams({
    response_type: "code", client_id: config.clientId, redirect_uri: here(), scope: "openid", state, code_challenge: challenge, code_challenge_method: "S256",
  })}`);
  return false;
}

export function signOut({ clientId, login }: Config) {
  sessionStorage.removeItem(KEY);
  location.assign(`${login}/logout?${new URLSearchParams({ client_id: clientId, logout_uri: here() })}`);
}

/** Sends a request as the signed-in person, renewing the sign-in once if it has run out. */
export async function withToken(url: string, options: RequestInit, config: Config): Promise<Response> {
  const tokens = stored<Tokens>(KEY);
  const send = (token: string) => fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  const first = tokens && (await send(tokens.access));
  if (first && first.status !== 401) return first;
  const renewed = tokens && (await exchange(config, { grant_type: "refresh_token", refresh_token: tokens.refresh }, tokens.refresh));
  if (renewed) return send(renewed);
  sessionStorage.removeItem(KEY);
  throw new Error("Your sign-in ran out. Copy anything you typed, then reload to sign in again.");
}
