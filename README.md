# Old News Oddities

A public browser tool for following curious reports in historical U.S. newspapers.
Real Library of Congress page scans, editable discovery topics, arbitrary live
full-text queries, random page discovery and a downloadable source trail.

<!-- coolcode:guide -->
Choose a topic, reuse a retained Headline Vault newspaper search, or search your own phrase, then open the original page to check the OCR and surrounding columns. Topic matches are historical reports, not verified events; save useful pages and export their source links. If a live request fails, import an official Library JSON response with its exact search URL; clippings stay usable and imports are clearly dated as imports.
<!-- /coolcode:guide -->

## Use it

The first shelf is a real retained LoC query for **mysterious airship**. Other
editable shelves explore perpetual motion, wireless telegraphy and sea serpents.
In **Search historic newspaper pages**, enter any phrase and dates, then submit to
search the public collection. Search modes are exact phrase, all words and any
word. **Load the next page** continues that query; **Filter these pages** only
filters the pages already loaded. **Surprise me** randomly selects a loaded page,
not a random item from the entire collection. No registration or API key required.

Save any page to the tab's clippings list, even across searches. Export a JSON
research receipt or CSV source list. Nothing is automatically persisted across
browser sessions. Images load from the Library of Congress. When you submit a search, CoolCode forwards its terms and filters to the Library. Matching searches share a cached result for up to one hour. Saved clippings stay local. The aggregate counter receives the tool ID.

## Shared newspaper collection

Expand **Explore Headline Vault’s retained newspaper searches**, load the collection, choose a captured query and select **Read these captured pages**. This loads the published [collection manifest](https://coolcode.ca/headlinevault/data/newspapers.json) and [retained captures](https://coolcode.ca/headlinevault/data/captures.json) only on request. It makes no new Library of Congress API request and does not imply a fresh source check. Each search retains its exact original query, source URL and capture date. Saved clipping receipts include that provenance and `mode: shared-headlinevault`; publication dates remain the newspaper dates. Shared pages support filtering, shuffle, clippings and export. The Headline Vault link carries the same query and geography into its paper/date browser, without automatically submitting a search.

The source is still historical **U.S. newspapers**, not a new Canadian newspaper collection. Unavailable or invalid shared data leaves the current shelf and saved clippings unchanged. `web/shared-collection.mjs` defines and validates the versioned contract and fixed CoolCode URLs. Add captures to Headline Vault through its documented workflow; new captures appear here on the next explicit load without editing this repository or running another collector. This does not change the existing weekly Old News Oddities collection schedule.

## Expand or customize

**Edit `web/config.json`.** Topics, labels, descriptions, search phrases, match
operators, date ranges, result count and request timeout live here. There is no
fixed topic count. Add another object to `topics`, for example:

```json
{
  "id": "mechanical-people",
  "label": "Mechanical people",
  "query": "mechanical man",
  "operator": "PHRASE",
  "fromYear": 1850,
  "toYear": 1930,
  "description": "Automata, stage inventions and accounts of mechanical people."
}
```

Use a unique lowercase slug for `id`. `operator` accepts `PHRASE`, `AND` or `OR`.
`pageSize` accepts 1–80 and controls how many pages are fetched per topic/query,
not the number of topics or the archive's coverage. All counts derive from the
actual data. Dates must form a valid ordered range. The live form accepts custom
queries without changing any repository file.

**Publishing a configuration change:** save the config to `main`. The workflow
checks its hash and automatically refreshes the shelves when it differs from the
retained capture, then validates, tests, builds and publishes. Code-only pushes
reuse retained data. Manual **Run workflow → refresh_data** also refreshes; a
weekly Wednesday collection does the same. Failed API requests leave the last
successful deployed version intact. The job commits a successful shelf only
after its checks. GitHub may pause inactive public-repository schedules.

Local refresh/build:

```sh
python3 scripts/collect.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

The default build is offline. `scripts/collect.py --if-config-changed` avoids
requests when the configuration already matches the shelf. Keep request spacing
at least four seconds. Increasing collection size costs one sequential API
request per topic. The collector prepares the whole shelf before replacing it.

## Evidence and limits

- `web/data/shelf.json` records retrieval time, exact source queries, response
  SHA-256 digests, source-reported match counts and normalized page metadata.
- The retained shelf is the first result page per query, not a statistically
  representative sample or an exhaustive index. Search ranking and OCR can change.
- Dates describe newspaper publication. The query total is `pagination.of`
  (matching pages), not `pagination.total` (result pages).
- Images and source links point to the actual digitized newspaper page.
  Short OCR excerpts are displayed only when part of the query appears in the
  stored excerpt. An excerpt can still miss the relevant story or misread words.
- Never infer that a report is true because it appears in a newspaper. Satire,
  fiction, advertisements and contested claims share pages with ordinary news.
- Source records are U.S. newspapers, although their coverage can mention Canada.

## Source, access and rights

The [current Chronicling America API](https://www.loc.gov/apis/additional-apis/chronicling-america-api/)
is the loc.gov JSON API; the legacy API was retired in 2025.
[Current API limits](https://www.loc.gov/apis/json-and-yaml/working-within-limits/)
state 20 JSON requests per minute; the app submits only explicit searches with
at least four seconds between starts. API requests
can be slow or blocked during heavy load. The Library explicitly warns that even
requests below its limit may receive HTTP 429 or HTML verification pages. CoolCode shares request pacing across both newspaper tools. Earlier results and clippings remain available when a request fails.

If the Library returns a temporary HTTP 502, 503 or 504, the browser can repeat
the same search once after eight seconds. Each attempt has its configured
time limit. A retry can extend the full search by at most 30 seconds, including
the wait. With the default settings the first attempt has up to 90 seconds
and the whole search has up to 120 seconds. Redirects stop the request
without forwarding private access details. The browser skips the retry when
the original time is almost up, the service sends
a Retry-After header, or the Library requests verification. Rate limits also
stop the search. Each attempt goes through the shared service, so recovery
leaves the first failure eligible for logging. Results can come from its cache.

Live requests use the documented `at=results,pagination` projection to avoid
unneeded response fields. This reduces payload size; it does not remove upstream
access controls or guarantee a faster search.

### Recover a search using an official JSON file

1. Set your query, then expand **Import Library of Congress results**. Its JSON
   link follows the attempted query and page, including a failed next-page request.
2. Open **Open this search as Library JSON** in a normal tab. If JSON appears,
   save it as a `.json` file. If the provider returns verification or an error,
   an HTML save is not usable JSON; use the provider's own interface as permitted.
3. Click **Use the linked search URL**, or paste the exact source URL of an
   already-saved response. The URL is explicit so a file is not silently associated
   with whichever form happens to be open.
4. Choose the JSON file. The app validates the collection, query, dates, page,
   count, available pagination metadata and source links before replacing results.
   Existing clippings stay intact. Choose **Save this page** to retain and export
   imported pages just like live results.

File reads are local. Imported pages carry `mode: imported`, their exact
`sourceUrl`, `importedAt`, date range and page information in each clipping's
research context. The upstream retrieval time is unknown (`retrievedAt: null`),
not the import time. Imports do not automatically continue network pagination.

[Rights and access](https://www.loc.gov/collections/chronicling-america/about-this-collection/rights-and-access/):
the Library believes the collection is in the public domain or has no known
copyright restrictions. Later third-party material can have separate rights;
inspect the source record before reuse. Attribute Library of Congress /
Chronicling America and the original newspaper.

## Development and deployment

Source is in `web/`, collector/build scripts in `scripts/`, tests in `tests/`.
No production dependencies. An optional private collector header is configured as described below. Node and Python use their standard
libraries. CI adds test-only Playwright to check the app at a repository subpath.
Successful main builds publish GitHub Pages. Preserve relative paths and do not
add a CNAME. The CoolCode catalogue owns the shared domain and tool registration.

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [pages.yml](.github/workflows/pages.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/oldnews-oddities/actions) with the [published freshness data](https://coolcode.ca/oldnews-oddities/data/shelf.json).
<!-- /schedule-reliability -->

## Optional Library of Congress exemption header

Scheduled shelves use the same newspaper gateway and search parameters as the interactive tool. Each shelf saves the upstream acquisition time returned by the gateway, its original LOC search URL and a digest of the acquisition response. The collection date `capturedAt` is the oldest acquisition among its shelves. The field `collectionCheckedAt` records when the collector finished checking every response. In GitHub Actions, `collectionRun` identifies the repository, run and attempt. An ordinary rebuild with matching configuration skips the source step and preserves this evidence. When the gateway times out or returns a temporary server error, the collector tries the official search directly. The saved collection is replaced only after every configured topic and the retained watchlist validate.

If the Library has issued an access-exemption User-Agent, add an **Actions repository secret** named `LOC_USER_AGENT` under **Settings → Secrets and variables → Actions → New repository secret**. The value is the exact one-line value supplied by the Library: email, one space, then the supplied token. Do not include `LOC_USER_AGENT=`, `User-Agent:`, quotes, a JSON object or a newline. Never put the value in `web/`, `config.json`, a commit, an Actions variable or a browser request.

The workflow passes this secret only to `scripts/collect.py`. `scripts/loc_http.py` sends it only to HTTPS `loc.gov` or `www.loc.gov` on the normal HTTPS port. All redirects are rejected before any private header is forwarded. Network errors use sanitized messages; raw response bodies and headers are not logged. A response echoing the header or token is discarded before it could become a published capture. Without this optional secret, the collector uses its ordinary public User-Agent; it may still encounter the provider's verification challenge.

After adding the secret, manually run the existing Pages workflow with **Refresh saved searches** (Headline Vault) or **Refresh all configured discovery shelves** (Old News Oddities) enabled. A normal code push remains an offline/config-change build and does not prove private-header collection succeeded. The existing request intervals and atomic last-good-capture behavior remain in force. For interactive searches, add the same one-line value as an encrypted Cloudflare Worker secret named `LOC_USER_AGENT` on `coolcode-visitor-api`. Deploy the Worker with its `/api/newspapers/search` route. The app sends search parameters to CoolCode. The Worker attaches the issued header to the fixed Chronicling America HTTPS endpoint, rejects redirects, and shares cached results for an hour. Original-source links and downloaded citations continue to point to the Library.

## Searchable examples

The offline build publishes selected saved searches as static pages with their own titles, original-scan citations and capture dates. Each page links to the complete tool with that capture already selected. The featured searches are declared in `scripts/topic_pages.py`.

When the provider declines or delays a search, the tool checks the currently published saved pages for the same filters and terms. It shows these partial matches separately with their original capture dates. The additional Halifax shelf searches the exact phrase from 1800–1930.


### Verified Halifax newspaper pages

A submitted search also checks the saved collection as soon as it starts. Four individually reviewed front pages cover the Halifax explosion on December 7–8, 1917. The two New York citations open digitized PDFs at the Library of Congress. The Oregon pages link to University of Oregon Libraries’ Historic Oregon Newspapers, which marks these scans as public domain. Short excerpts support matching, and each citation displays its publication date and archive. The complete live search runs separately and its totals come from the live response. `web/verified-pages.mjs` holds this reviewed evidence separately from scheduled receipts so a later refresh preserves it.
