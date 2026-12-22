// The consent page's code (connect.html), in a file of its own so the page's security policy can refuse inline scripts.
// `supabase` is supabase-js-2.119.2.js, the library's own browser build (npm @supabase/supabase-js, dist/umd/supabase.js),
// kept here (22 Dec 2026) so nobody else's server can change what runs on the page where people sign in. To update it:
// copy the new version's file here under its version's name and change connect.html.
const { createClient } = supabase;

const SUPABASE_URL = "https://hhihwpficiauvhpijxkz.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_sxHT-eHE_HOMWwhJakCZtw_DCuJf9UO";
// The Services ID for signing in with Apple on the web (Apple Developer › Identifiers), also in supabase/config.toml.
const APPLE_SERVICES_ID = "app.stonefield.tagwerk.web";

const db = createClient(SUPABASE_URL, PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };
const authorizationId = new URLSearchParams(location.search).get("authorization_id");

function fail(message) {
  $("error").textContent = message;
  show("error");
}

async function sha256Hex(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Apple gets the hashed nonce and puts it in its token; Supabase gets the raw one and checks they match (as in the app).
$("apple").onclick = async () => {
  show("error", false);
  $("apple").disabled = true;
  try {
    const nonce = crypto.randomUUID();
    AppleID.auth.init({
      clientId: APPLE_SERVICES_ID, scope: "", redirectURI: `${location.origin}/connect.html`,
      usePopup: true, nonce: await sha256Hex(nonce),
    });
    const { authorization } = await AppleID.auth.signIn();
    const { error } = await db.auth.signInWithIdToken({ provider: "apple", token: authorization.id_token, nonce });
    if (error) throw error;
    await start();
  } catch (e) {
    // Closing Apple's window isn't an error worth showing.
    if (e?.error !== "popup_closed_by_user") fail(e?.message ?? "Signing in with Apple didn't work. Try again.");
  } finally {
    $("apple").disabled = false;
  }
};

$("emailtoggle").onclick = (e) => {
  e.preventDefault();
  show("emailform");
};

$("emailform").onsubmit = async (e) => {
  e.preventDefault();
  show("error", false);
  const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  if (error) return fail(error.message);
  await start();
};

$("signout").onclick = async (e) => {
  e.preventDefault();
  await db.auth.signOut();
  location.reload();
};

async function decide(approve) {
  $("allow").disabled = $("deny").disabled = true;
  const { data, error } = approve
    ? await db.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
    : await db.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error) {
    $("allow").disabled = $("deny").disabled = false;
    return fail(error.message);
  }
  location.href = data.redirect_url;
}
$("allow").onclick = () => decide(true);
$("deny").onclick = () => decide(false);

async function listApps() {
  const { data, error } = await db.auth.oauth.listGrants();
  if (error) return fail(error.message);
  const list = $("apps");
  list.replaceChildren();
  show("none", data.length === 0);
  for (const grant of data) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = grant.client.name || "An app";
    const button = document.createElement("button");
    button.textContent = "Disconnect";
    button.onclick = async () => {
      button.disabled = true;
      const { error } = await db.auth.oauth.revokeGrant({ clientId: grant.client.id });
      if (error) { button.disabled = false; return fail(error.message); }
      await listApps();
    };
    item.append(name, button);
    list.append(item);
  }
}

async function start() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    show("signin");
    return;
  }
  show("signin", false);
  // An Apple ID that has never been used in the app gets a new, empty account when it signs in here: say so instead of
  // connecting an empty Feina. Every account that has used the app has an `access` row (its free month or subscription).
  const { data: access } = await db.from("access").select("user_id").maybeSingle();
  if (!access) {
    await db.auth.signOut();
    $("lead").textContent = "This Apple ID isn't using Feina yet. In the Feina app on your iPhone, sign in with Apple " +
      "(Account › Signed in as), then connect again.";
    show("signin");
    return;
  }
  if (!authorizationId) {
    $("title").textContent = "Your connected apps";
    $("lead").textContent = "Apps you've allowed to use your Feina. Disconnect one and it loses access straight away.";
    show("manage");
    return listApps();
  }
  const { data, error } = await db.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) return fail(error.message);
  // Allowed before: straight back to the app.
  if (!("authorization_id" in data)) {
    location.href = data.redirect_url;
    return;
  }
  $("title").textContent = `Connect ${data.client.name || "an app"}`;
  $("lead").textContent = "Check who's asking, then allow or don't.";
  $("client").textContent = data.client.name || "An app";
  show("consent");
}

start().catch((e) => fail(e?.message ?? "Something went wrong. Reload the page."));
