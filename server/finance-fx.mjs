import {HttpError} from './platform.mjs';
let cached=null;
export async function latestUsdGbp(fetcher=fetch,now=Date.now()){
 if(cached&&now-cached.checkedAt<300000)return cached;
 let response,data;try{response=await fetcher('https://api.frankfurter.dev/v2/rate/USD/GBP',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(6000),redirect:'error'});if(!response.ok)throw Error();data=await response.json();}catch{throw new HttpError(503,'The latest exchange rate is unavailable. Retry or choose a manual rate.');}
 const date=Date.parse(data.date+'T00:00:00Z');
 if(data.base!=='USD'||data.quote!=='GBP'||!Number.isFinite(data.rate)||data.rate<=0||data.rate>5||!/^\d{4}-\d{2}-\d{2}$/.test(data.date||'')||!Number.isFinite(date)||date>now+86400000||now-date>7*86400000)throw new HttpError(503,'The exchange rate was missing or out of date. Retry or choose a manual rate.');
 cached={rate:data.rate,date:data.date,checkedAt:now,source:'Frankfurter',base:'USD',quote:'GBP'};return cached;
}

