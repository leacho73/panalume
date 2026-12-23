import { tr } from './messages.js';
// A Home Assistant page inside a Panalume card, in the Home Assistant app (#138).
//
// In the iOS and Android apps, Home Assistant's frontend signs in by asking the app for
// a token ("external auth"). Every frame can see the app's channel for that, so a
// dashboard nested in a Panalume card asks too, but the app answers only the top page:
// the nested dashboard waits on "Loading data" for ever. Safari and other browsers
// keep the login in the browser instead, which the nested page finds by itself.
//
// So inside the app, Panalume gives the nested page a channel of its own
// (externalAppV2, which Home Assistant's frontend checks first) and answers its token
// requests from the app's own signed-in session, the Home Assistant page around Panalume.

/** Is Panalume running inside the Home Assistant app (rather than a browser)? */
export function inHaApp() {
  try {
    const top = window.top;
    return !!(top.externalAppV2 || top.externalApp || top.webkit?.messageHandlers?.getExternalAuth);
  } catch {
    return false;
  }
}

// The app's signed-in session: Home Assistant's frontend around Panalume.
const outerAuth = () => { try { return window.parent.document.querySelector('home-assistant')?.hass?.auth; } catch { return null; } };

async function token(force) {
  const auth = outerAuth();
  if (!auth) throw new Error(tr("No Home Assistant session around Panalume"));
  if (force || auth.expired) await auth.refreshAccessToken?.(force);
  const expires = Number(auth.data?.expires) || Date.now() + 1800e3;
  return { access_token: auth.accessToken || auth.data?.access_token, expires_in: Math.max(60, Math.round((expires - Date.now()) / 1000)) };
}

// What the nested frontend asks the app over its message bus; only "config/get" needs
// an answer for it to carry on (the app's features, all off here).
const CONFIG = { hasSettingsScreen: false, canWriteTag: false, hasExoPlayer: false, canCommissionMatter: false, canImportThreadCredentials: false, hasAssist: false, hasBarCodeScanner: 0, canSetupImprov: false };

/** Give a nested Home Assistant page in `frame` its own sign-in channel, answered from
 *  the app's session. Call it as the frame starts loading; it keeps watching the frame
 *  (it's replaced on every navigation) until `stop` is called. */
export function bridgeFrame(frame) {
  const fit = () => {
    let w;
    try { w = frame.contentWindow; if (!w || w.__panalumeBridge || w.location.href === 'about:blank') return; } catch { return; }
    w.__panalumeBridge = true;
    w.externalAppV2 = {
      postMessage(json) {
        let m;
        try { m = JSON.parse(json); } catch { return; }
        if (m.type === 'getExternalAuth') {
          token(m.payload?.force).then((t) => w[m.payload.callback]?.(true, t), (e) => w[m.payload.callback]?.(false, String(e?.message || e)));
        } else if (m.type === 'revokeExternalAuth') {
          w[m.payload?.callback]?.(true, {});
        } else if (m.type === 'externalBus' && m.payload?.type === 'config/get') {
          setTimeout(() => w.externalBus?.({ id: m.payload.id, type: 'result', success: true, result: CONFIG }));
        }
      },
    };
  };
  // The frame's page is replaced as it loads (and on each navigation), so keep fitting
  // the channel to whatever page is in it: often at first, then now and then.
  let n = 0;
  const fast = setInterval(() => { fit(); if (++n > 400) clearInterval(fast); }, 5);
  const slow = setInterval(fit, 500);
  frame.addEventListener('load', fit);
  return () => { clearInterval(fast); clearInterval(slow); frame.removeEventListener('load', fit); };
}
