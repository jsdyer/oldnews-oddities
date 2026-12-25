const gateway = 'https://coolcode-visitor-api.jeffdyer.workers.dev/api/newspapers/search';

function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, {once: true});
  });
}

function retryAdvice(header) {
  if (!header) return 'Try again in a minute or open the search at the Library.';
  if (/^\d+$/.test(header)) return `Wait at least ${header} seconds before searching again.`;
  const time = Date.parse(header);
  return Number.isFinite(time) ? `Try again after ${new Date(time).toUTCString()}.` : 'Please try again later.';
}

// A Library gateway failure can itself take 50 seconds. Leave a bounded
// extra 30 seconds for one retry, without extending the first attempt or
// ignoring an explicit cancellation. The pause uses the same overall clock.
export async function searchNewspapers(sourceUrl, signal = new AbortController().signal, {
  onStatus = () => {}, onStart = () => {}, minimumIntervalMs = 4000, timeoutMs = 90000
} = {}) {
  const target = new URL(gateway);
  target.search = new URL(sourceUrl).search;
  const deadline = Date.now() + timeoutMs;
  const overall = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs + 30000)]);
  const seconds = Math.max(8, Math.ceil(minimumIntervalMs / 1000));
  for (let attempt = 1; attempt <= 2; attempt++) {
    overall.throwIfAborted();
    onStart();
    const response = await fetch(target, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([overall, AbortSignal.timeout(timeoutMs)]),
      headers: {Accept: 'application/json'}
    });
    const isJSON = (response.headers.get('content-type') || '').includes('application/json');
    if (!response.ok) {
      const issue = isJSON ? (await response.json().catch(() => null))?.error : null;
      const {status} = response;
      const retryAfter = response.headers.get('Retry-After');
      const message = typeof issue?.message === 'string' ? issue.message : '';
      // The gateway labels verification challenges separately in the message.
      const temporary = [502, 503, 504].includes(status) && issue?.code === `loc_http_${status}`
        && message.startsWith(`The Library of Congress returned HTTP ${status} for this search.`);
      if (temporary && attempt === 1 && retryAfter === null && deadline - Date.now() > seconds * 1000 + 10000) {
        onStatus(`The Library returned HTTP ${status}. Trying the same search once more in ${seconds} seconds. You can still read the pages below.`);
        await pause(seconds * 1000, overall);
        onStatus('Trying the Library search again. The retry can add up to 30 seconds to the original time limit.');
        continue;
      }
      if (temporary) throw new Error(message + ' ' + retryAdvice(retryAfter));
      if (status === 429) throw new Error('Newspaper searches are temporarily limited. ' + (retryAfter ? retryAdvice(retryAfter) : message || 'Please try again later.'));
      if (issue?.code === 'source_redirect') throw new Error('The Library redirected this search. Open the original Library link to continue, or use the saved pages below.');
      if (issue?.code === 'source_unavailable') throw new Error('The Library of Congress could not complete this live search.');
      throw new Error(message || `Newspaper search returned HTTP ${status}. Try again later.`);
    }
    if (!isJSON) throw new Error('Newspaper search returned a web page instead of JSON.');
    const result = await response.json();
    if (!Array.isArray(result?.data?.results) || !result?.data?.pagination || !Number.isFinite(Date.parse(result.fetched_at))) {
      throw new Error('Newspaper search returned an incomplete archive response.');
    }
    return {...result, retried: attempt === 2};
  }
}
