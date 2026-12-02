/**
 * The game's one door to the RGS.
 *
 * createRgs(params) returns the same interface whether it talks to the real
 * Stake Engine RGS (when the launch URL carries rgs_url) or to the in-browser
 * stand-in (when it does not):
 *
 *   authenticate()            -> { balance, config, round }
 *   play({ amount, mode })    -> { balance, round }       amount: base bet, 1_000_000 = 1.00
 *   endRound()                -> { balance }
 *   balance()                 -> { balance }
 *   event(string)             -> { event }
 *   replay({ game, version, mode, event }) -> { payoutMultiplier, costMultiplier, state }
 *
 * Failures throw RgsError with a .code from the RGS (ERR_IPB, ERR_IS, ...).
 * The RGS host is always read from the URL. It is never written into the build.
 */

export const MICRO = 1_000_000; // API money: 1_000_000 = 1.00
export const BOOK_UNIT = 100; // book money: 100 = 1x the base bet

export class RgsError extends Error {
  constructor(code, message, status = 0) {
    super(message || code);
    this.name = 'RgsError';
    this.code = code;
    this.status = status;
  }
}

/** Launch parameters, from the query string Stake Engine opens the game with. */
export function readLaunchParams(search = globalThis.location?.search || '') {
  const q = new URLSearchParams(search);
  const lang = (q.get('lang') || 'en').toLowerCase();
  return {
    sessionID: q.get('sessionID') || '',
    rgsUrl: q.get('rgs_url') || '',
    lang: lang === 'br' ? 'pt' : lang,
    currency: (q.get('currency') || '').toUpperCase(),
    device: q.get('device') === 'mobile' ? 'mobile' : 'desktop',
    social: q.get('social') === 'true',
    demo: q.get('demo') === 'true',
    replay: q.get('replay') === 'true',
    game: q.get('game') || '',
    version: q.get('version') || '',
    mode: q.get('mode') || '',
    event: q.get('event') || '',
    amount: Number(q.get('amount')) || 0,
    // Local stand-in only: play one chosen book id every round.
    force: q.get('force') ? Number(q.get('force')) : null,
  };
}

function remoteRgs({ rgsUrl, sessionID, lang, currency: launchCurrency }) {
  // The session's own currency, once authenticate() has reported it.
  let currency = launchCurrency;
  const base = /^https?:\/\//.test(rgsUrl) ? rgsUrl.replace(/\/$/, '') : `https://${rgsUrl}`;

  async function call(method, path, body) {
    let response;
    try {
      response = await fetch(base + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new RgsError('ERR_NETWORK', 'Network error');
    }
    let data = null;
    try { data = await response.json(); } catch { /* an empty or non-JSON body */ }
    if (!response.ok || data?.error) {
      const code = data?.error || data?.code || (response.status === 404 ? 'NOT_FOUND' : 'ERR_GEN');
      throw new RgsError(String(code), data?.message || '', response.status);
    }
    return data;
  }

  return {
    isLocal: false,
    authenticate: async () => {
      const session = await call('POST', '/wallet/authenticate', { sessionID, language: lang });
      if (session?.balance?.currency) currency = session.balance.currency;
      return session;
    },
    balance: () => call('POST', '/wallet/balance', { sessionID }),
    play: ({ amount, mode }) => call('POST', '/wallet/play', { sessionID, amount, mode: String(mode).toUpperCase(), currency }),
    endRound: () => call('POST', '/wallet/end-round', { sessionID }),
    event: (event) => call('POST', '/bet/event', { sessionID, event: String(event) }),
    replay: ({ game, version, mode, event }) =>
      call('GET', `/bet/replay/${encodeURIComponent(game)}/${encodeURIComponent(version)}/${encodeURIComponent(mode)}/${encodeURIComponent(event)}`),
  };
}

export async function createRgs(params = readLaunchParams()) {
  if (params.rgsUrl) return remoteRgs(params);
  const { createLocalRgs } = await import('./rgs-local.js');
  return createLocalRgs({ currency: params.currency || 'USD', social: params.social, force: params.force });
}

/**
 * One shape for a round, wherever it came from (play, authenticate or replay).
 *
 *   events            the book's events, in play order
 *   payoutMultiplier  total win as a multiple of the base bet (12.5 = 12.5x)
 *   costMultiplier    what the round cost, as a multiple of the base bet
 *   active            true while the win is still to be collected with endRound()
 *
 * The RGS reports payoutMultiplier as a multiple; books carry it in hundredths.
 * The last event (finalWin) always carries hundredths, so it settles which one
 * a given response used.
 */
export function normalizeRound(round, fallback = {}) {
  if (!round) return null;
  const events = Array.isArray(round.state) ? round.state : Array.isArray(round.events) ? round.events : [];
  const final = events.length ? events[events.length - 1] : null;
  let payoutMultiplier = Number(round.payoutMultiplier) || 0;
  if (final && final.type === 'finalWin' && Number.isFinite(final.amount)) {
    payoutMultiplier = final.amount / BOOK_UNIT;
  }
  return {
    betID: round.betID ?? null,
    mode: String(round.mode || fallback.mode || 'base').toLowerCase(),
    amount: Number(round.amount ?? fallback.amount ?? 0),
    costMultiplier: Number(round.costMultiplier ?? fallback.costMultiplier ?? 1),
    payoutMultiplier,
    active: round.active ?? payoutMultiplier > 0,
    events,
  };
}
