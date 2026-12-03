import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {searchSpec,searchUrl,normalizeResponse,safeUrl,textUrl,matchedExcerpt,filterRecords,csv,receipt} from '../web/model.mjs';
const shelf=JSON.parse(fs.readFileSync(new URL('../web/data/shelf.json',import.meta.url)));
const config=JSON.parse(fs.readFileSync(new URL('../web/config.json',import.meta.url)));
const watchlist=JSON.parse(fs.readFileSync(new URL('../scripts/retained-watchlist.json',import.meta.url)));
test('arbitrary search terms and dates reach page-specific provider query',()=>{const s=searchSpec('mechanical man','PHRASE',1850,1920);const u=new URL(searchUrl(s,20,2));assert.equal(u.searchParams.get('qs'),'mechanical man');assert.equal(u.searchParams.get('dl'),'page');assert.equal(u.searchParams.get('start_date'),'1850-01-01');assert.equal(u.searchParams.get('sp'),'2');assert.equal(new URL(searchUrl(s,20,2,false)).searchParams.has('fo'),false);});
test('invalid requests rejected before fetching',()=>{for(const args of [['','AND',1900,1920],['a','BAD',1900,1920],['a','AND',1920,1900],['a','OR',100,1920]])assert.throws(()=>searchSpec(...args));});
test('provider match count uses of, not page total',()=>{const r=normalizeResponse({results:[{page_id:'one',url:'http://www.loc.gov/resource/test/?sp=2',date:'1900-01-01',title:'<script>not HTML</script>',image_url:['https://evil.test/x.jpg'],number_page:['2']},{page_id:'one',url:'https://www.loc.gov/resource/test/?sp=2',date:'1900-01-01'}],pagination:{of:59,total:10}});assert.equal(r.total,59);assert.equal(r.records.length,1);assert.equal(r.records[0].image,null);assert.equal(r.records[0].title,'<script>not HTML</script>');});
test('untrusted links are not published',()=>{assert.equal(safeUrl('javascript:alert(1)'),null);assert.equal(safeUrl('https://www.loc.gov.evil.test/resource'),null);assert.equal(safeUrl('https://name@www.loc.gov/resource'),null);assert.equal(safeUrl('http://www.loc.gov/resource/a'),'https://www.loc.gov/resource/a');});
test('legitimate empty search distinct from malformed API response',()=>{assert.deepEqual(normalizeResponse({results:[],pagination:{of:0,total:0}}),{records:[],total:0});assert.throws(()=>normalizeResponse({error:'rate limited'}));assert.throws(()=>normalizeResponse({results:[{url:'https://evil.test/'}],pagination:{of:1}}));});
test('OCR excerpts are offered only when a query term appears',()=>{assert.equal(matchedExcerpt({ocrExcerpt:'ordinary weather report'},'sea serpent'),'');assert.match(matchedExcerpt({ocrExcerpt:'A report about a sea serpent was contested.'},'sea serpent'),/serpent/);});
test('saved receipt stays source-linked and CSV neutralizes formulas',()=>{const r={id:'a',title:'=SUM(A1)',date:'1900-01-01',city:'A',state:'B',url:'https://www.loc.gov/resource/a'};assert.match(csv([r]),/"'=SUM/);assert.equal(receipt([r],{query:'test'},'now').records[0].url,r.url);assert.equal(new URL(textUrl(r.url)).searchParams.get('st'),'text');});
test('shelf covers the configured topics and the reviewed watchlist',()=>{
  const primary = config.topics.map(topic => topic.id);
  const extra = watchlist.map(topic => topic.id);
  const ids = shelf.topics.map(topic => topic.id);
  assert.deepEqual(ids.slice(0, primary.length), primary);
  if (shelf.topicsSha256) assert.deepEqual(ids.slice(primary.length), extra);
  else assert.ok(ids.slice(primary.length).every(id => extra.includes(id)));
  for(const topic of shelf.topics){
    assert.ok(topic.records.length>0);
    assert.ok(topic.total>=topic.records.length);
    assert.equal(filterRecords(topic.records,'').length,topic.records.length);
    for(const record of topic.records) assert.ok(safeUrl(record.url));
  }
});

import {sourceSearch,importLibraryResults,readLibraryResponse,searchError} from '../web/model.mjs';
const importSpec=searchSpec('Halifax','AND',1917,1917);
const importUrl=searchUrl(importSpec,12,2);
const rawPage={results:[{page_id:'import-page',url:'https://www.loc.gov/resource/sn123/1917-12-07/ed-1/?sp=1',date:'1917-12-07',title:'Halifax report',number_page:['1']}],pagination:{of:20,current:2,perpage:12}};
test('API projection excludes unrelated fields but normal source link stays HTML',()=>{const u=new URL(searchUrl(importSpec));assert.equal(u.searchParams.get('at'),'results,pagination');assert.equal(new URL(searchUrl(importSpec,12,1,false)).searchParams.has('at'),false);});
test('raw import retains exact source page and labels import time separately',()=>{const r=importLibraryResults(rawPage,importUrl,'2026-11-23T06:00:00Z');assert.equal(r.page,2);assert.equal(r.pageSize,12);assert.equal(r.query,'Halifax');assert.equal(r.records[0].title,'Halifax report');assert.equal(r.mode,'imported');assert.equal(r.importedAt,'2026-11-23T06:00:00Z');assert.equal(r.retrievedAt,null);assert.equal(r.startDate,'1917-01-01');assert.equal(r.sourceUrl,importUrl);});
test('import rejects wrong origins, unsupported filters, dates and paging',()=>{for(const url of [importUrl.replace('www.loc.gov','evil.test'),importUrl.replace('https://','http://'),importUrl.replace('https://','https://user@'),importUrl+'&fa=location:maine',importUrl+'&qs=other',importUrl.replace('1917-01-01','1917-02-30'),importUrl.replace('sp=2','sp=0'),importUrl.replace('c=12','c=999'),importUrl.replace('ops=AND','ops=BAD')])assert.throws(()=>sourceSearch(url));assert.throws(()=>importLibraryResults(rawPage,searchUrl(importSpec,12,1)),/does not match/);assert.throws(()=>importLibraryResults({...rawPage,pagination:{...rawPage.pagination,perpage:20}},importUrl),/does not match/);assert.throws(()=>importLibraryResults({results:[],pagination:{}},importUrl));});
test('readable provider errors distinguish throttling, forbidden, HTML and JSON',async()=>{await assert.rejects(readLibraryResponse(new Response('limited',{status:429})),/limiting requests/);await assert.rejects(readLibraryResponse(new Response('refused',{status:403})),/refused/);await assert.rejects(readLibraryResponse(new Response('<html>verify</html>',{status:200,headers:{'content-type':'text/html'}})),/web page instead of JSON/);await assert.rejects(readLibraryResponse(new Response('challenge',{headers:{'content-type':'text/html','cf-mitigated':'challenge'}})),/verification page/);assert.deepEqual(await readLibraryResponse(new Response(JSON.stringify(rawPage),{headers:{'content-type':'application/json'}})),rawPage);assert.match(searchError(new TypeError('Failed to fetch')),/could not reach CoolCode/);assert.match(searchError({name:'TimeoutError'}),/timed out/);});
