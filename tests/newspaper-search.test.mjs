import test from 'node:test';
import assert from 'node:assert/strict';
import {searchNewspapers} from '../web/newspaper-search.mjs';

const url = 'https://www.loc.gov/newspapers/?qs=halifax&sp=2';
const reply = {fetched_at:'2026-12-04T13:22:45Z', data:{results:[], pagination:{of:0}}};
const failure = (status, headers) => Response.json({error:{
  code:`loc_http_${status}`, message:`The Library of Congress returned HTTP ${status} for this search. Library request ID sample.`
}}, {status, headers});

test('a brief archive failure retries exactly the same page once, with pacing and progress', async t => {
  const calls = [], events = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    calls.push([target.href, options]);
    return calls.length === 1 ? failure(503) : Response.json(reply);
  });
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {assert.equal(ms, 9000); queueMicrotask(fn);});
  const result = await searchNewspapers(url, new AbortController().signal, {
    minimumIntervalMs:9000, onStatus:s => events.push(s), onStart:() => events.push('start')
  });
  assert.deepEqual(result, {...reply, retried:true});
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], calls[1][0]);
  assert.notEqual(calls[0][1].signal, calls[1][1].signal);
  assert.match(calls[0][0], /qs=halifax&sp=2$/);
  assert.equal(events.filter(x => x === 'start').length, 2);
  assert.match(events[1], /HTTP 503.*9 seconds/);
});

test('persistent failure stops at two, retaining the reference and advice', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => failure(502));
  t.mock.method(globalThis, 'setTimeout', fn => queueMicrotask(fn));
  await assert.rejects(searchNewspapers(url, new AbortController().signal), /HTTP 502.*request ID sample.*Try again/);
  assert.equal(calls.mock.callCount(), 2);
});

test('no retries on verification, limits, explicit delay, unknown errors, invalid results or insufficient time', async t => {
  const blocked = Response.json({error:{code:'loc_http_503',message:'The Library requested browser verification.'}}, {status:503});
  const cases = [
    [Response.json({error:{code:'source_redirect'}},{status:502}), /redirected this search/],
    [blocked, /verification/], [failure(403), /403/], [failure(429, {'Retry-After':'60'}), /60 seconds/],
    [failure(503, {'Retry-After':'120'}), /120 seconds/], [failure(504), /504/, 15000],
    [Response.json({error:{code:'source_unavailable'}},{status:503}), /could not complete/],
    [Response.json({}), /incomplete/]
  ];
  for (const [response, error, timeoutMs] of cases) {
    const calls = t.mock.method(globalThis, 'fetch', async () => response);
    await assert.rejects(searchNewspapers(url, new AbortController().signal, {timeoutMs}), error);
    assert.equal(calls.mock.callCount(), 1);
    calls.mock.restore();
  }
});

test('the original deadline can abort the wait without sending another request', async t => {
  const controller = new AbortController();
  const calls = t.mock.method(globalThis, 'fetch', async () => failure(504));
  await assert.rejects(searchNewspapers(url, controller.signal, {
    onStatus:() => queueMicrotask(() => controller.abort())
  }), {name:'AbortError'});
  assert.equal(calls.mock.callCount(), 1);
});

test('two slow Library responses fit the bounded retry, with the first attempt still capped', async t => {
  let elapsed=0, calls=0;
  const timers=[];
  t.mock.method(Date,'now',()=>elapsed);
  t.mock.method(AbortSignal,'timeout',ms=>{
    const timer=new AbortController();
    timers.push({end:elapsed+ms,timer});
    return timer.signal;
  });
  function advance(ms){
    elapsed+=ms;
    for (const {end,timer} of timers) if(end<=elapsed)timer.abort();
  }
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{advance(ms);queueMicrotask(fn);});
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    calls++;
    advance(50000);
    options.signal.throwIfAborted();
    return calls===1?failure(503):Response.json(reply);
  });
  const result=await searchNewspapers(url);
  assert.equal(result.retried,true);
  assert.equal(elapsed,108000);
  assert.deepEqual(timers.map(t=>t.end),[120000,90000,148000]);
});
