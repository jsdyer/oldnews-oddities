#!/usr/bin/env python3
"""Retain a small real LoC page-search shelf; all topics are editable in config."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from loc_http import read_loc
ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://www.loc.gov/collections/chronicling-america/'
GATEWAY = 'https://coolcode-visitor-api.jeffdyer.workers.dev/api/newspapers/search'
PUBLIC_AGENT = 'CoolCode public data collector (+https://coolcode.ca/)'

def validate_config(c):
    if not isinstance(c, dict) or c.get('schemaVersion') != 1 or not isinstance(c.get('topics'), list) or not c['topics']:
        raise ValueError('config needs one or more topics')
    if not isinstance(c.get('pageSize'), int) or not 1 <= c['pageSize'] <= 80:
        raise ValueError('pageSize must be 1–80')
    if not isinstance(c.get('requestTimeoutSeconds'), int) or not 10 <= c['requestTimeoutSeconds'] <= 120:
        raise ValueError('request timeout must be 10–120 seconds')
    if not isinstance(c.get('minimumRequestIntervalSeconds'), (int,float)) or c['minimumRequestIntervalSeconds'] < 4:
        raise ValueError('leave at least four seconds between requests')
    ids=[]
    for t in c['topics']:
        if not all(isinstance(t.get(k), str) and t[k].strip() for k in ('id','label','query','description')):
            raise ValueError('topic needs id, label, query and description')
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', t['id']) or t['id'] in ids:
            raise ValueError('topic IDs must be unique slugs')
        if t.get('operator') not in ('PHRASE','AND','OR') or not 1600 <= t.get('fromYear',0) <= t.get('toYear',0) <= 2100:
            raise ValueError('invalid operator or year range')
        ids.append(t['id'])
    return c

def source_url(topic, count):
    return BASE + '?' + urlencode({'c':count,'sp':1,'st':'gallery','dl':'page','searchType':'advanced','qs':topic['query'],'ops':topic['operator'],'start_date':f"{topic['fromYear']}-01-01",'end_date':f"{topic['toYear']}-12-31",'fo':'json','at':'results,pagination'})


def read_topic(url, timeout):
    request = Request(GATEWAY + '?' + urlsplit(url).query,
                      headers={'User-Agent': PUBLIC_AGENT, 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=timeout) as response:
            raw = response.read(4_000_001)
        if len(raw) > 4_000_000:
            raise ValueError('Newspaper gateway response exceeded its size limit')
        envelope = json.loads(raw)
        captured = datetime.fromisoformat(envelope['fetched_at'].replace('Z', '+00:00'))
        now = datetime.now(timezone.utc)
        if captured.tzinfo is None or not now - timedelta(hours=1) <= captured <= now + timedelta(minutes=1):
            raise ValueError('Newspaper gateway response has an invalid acquisition time')
        return envelope['data'], captured, hashlib.sha256(raw).hexdigest(), 'CoolCode newspaper gateway'
    except HTTPError as error:
        if error.code not in (502, 503, 504):
            raise
    except (URLError, TimeoutError):
        pass
    print('Newspaper gateway unavailable. Checking the original Library of Congress query.', flush=True)
    raw = read_loc(url, timeout=timeout, limit=12_000_000, default_agent=PUBLIC_AGENT)
    return json.loads(raw), datetime.now(timezone.utc), hashlib.sha256(raw).hexdigest(), 'Library of Congress'

def safe_url(v, images=False):
    if not isinstance(v,str): return None
    if v.startswith('http://www.loc.gov/'): v='https://'+v[7:]
    p=urlsplit(v)
    allowed=('www.loc.gov','loc.gov','tile.loc.gov') if images else ('www.loc.gov','loc.gov')
    return v if p.scheme=='https' and p.hostname in allowed and not p.username else None

def normalize(item):
    url=safe_url(item.get('url'))
    date=item.get('date','')
    if not url or '/resource/' not in url or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',date): return None
    images=[safe_url(x,True) for x in item.get('image_url',[]) if '/image-services/' in x and '.jpg' in x]
    descriptions=item.get('description',[])
    return {'id':item.get('page_id') or url,'title':item.get('title','Untitled newspaper page'),'date':date,'url':url,'image':images[0] if images else None,'paper':next(iter(item.get('partof_title',[])),''),'city':next(iter(item.get('location_city',[])),''),'state':next(iter(item.get('location_state',[])),''),'language':item.get('language',[]),'ocrExcerpt':' '.join(descriptions)[:900],'lccn':next(iter(item.get('number_lccn',[])),''),'page':str(int(next(iter(item.get('number_page',['0'])),0))) or ''}

def normalize_response(data):
    if not isinstance(data,dict) or not isinstance(data.get('results'),list) or not isinstance(data.get('pagination'),dict): raise ValueError('Unexpected LoC response')
    records=[]; seen=set()
    for raw in data['results']:
        record=normalize(raw)
        if record and record['id'] not in seen: records.append(record);seen.add(record['id'])
    if data['results'] and not records: raise ValueError('Response contained no usable newspaper page records')
    total=data['pagination'].get('of',len(records))
    if not isinstance(total,int) or total<0: raise ValueError('Invalid total')
    return records,total

def configured_topics(root):
    config_bytes=(root/'web/config.json').read_bytes()
    config=validate_config(json.loads(config_bytes)); digest=hashlib.sha256(config_bytes).hexdigest()
    watchlist=root/'scripts/retained-watchlist.json'
    extra=json.loads(watchlist.read_text()) if watchlist.exists() else []
    all_topics=validate_config({**config,'topics':[*config['topics'],*extra]})['topics']
    selection = hashlib.sha256(json.dumps(all_topics, sort_keys=True).encode()).hexdigest()
    return config, all_topics, digest, selection


def needs_refresh(root=ROOT):
    _, _, digest, selection = configured_topics(root)
    dest = root/'web/data/shelf.json'
    if not dest.exists():
        return True
    saved = json.loads(dest.read_text())
    return (saved.get('configSha256') != digest or saved.get('topicsSha256') != selection
            or not saved.get('collectionCheckedAt'))


def collect(root=ROOT, if_changed=False):
    if if_changed and not needs_refresh(root):
        print('Configuration unchanged; retaining current shelf.')
        return
    config, all_topics, digest, selection = configured_topics(root)
    dest = root/'web/data/shelf.json'
    topics=[]
    times=[]
    for i,t in enumerate(all_topics):
        if i: time.sleep(max(4,config.get('minimumRequestIntervalSeconds',4)))
        url=source_url(t,config['pageSize']); print('Collecting '+t['id'],flush=True)
        data,captured,digest_source,transport=read_topic(url,config['requestTimeoutSeconds'])
        records,total=normalize_response(data)
        times.append(captured)
        topics.append({'id':t['id'],'label':t['label'],'description':t['description'],'query':t['query'],'operator':t['operator'],'fromYear':t['fromYear'],'toYear':t['toYear'],'total':total,'records':records,'sourceUrl':url,'sourceSha256':digest_source,'sourceTransport':transport,'sourceCheckedAt':captured.isoformat()})
        print(f'  {len(records)} pages; {total} search matches',flush=True)
    completed = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
    result={'schemaVersion':1,'capturedAt':min(times).astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),'collectionCheckedAt':completed,'configSha256':digest,'topicsSha256':selection,'publisher':'Library of Congress / Chronicling America','topics':topics}
    if os.environ.get('GITHUB_ACTIONS') == 'true':
        result['collectionRun'] = {'repository': os.environ['GITHUB_REPOSITORY'], 'id': os.environ['GITHUB_RUN_ID'], 'attempt': os.environ['GITHUB_RUN_ATTEMPT']}
    dest.parent.mkdir(exist_ok=True)
    temp=dest.with_suffix('.tmp');temp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');temp.replace(dest)
    print('Saved validated shelf.')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--if-config-changed',action='store_true')
    group.add_argument('--needs-refresh',action='store_true',help='Print true or false without requesting newspaper data.')
    args=parser.parse_args()
    if args.needs_refresh:
        print('true' if needs_refresh() else 'false')
    else:
        collect(if_changed=args.if_config_changed)
