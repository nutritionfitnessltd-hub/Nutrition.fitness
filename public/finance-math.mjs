// Planning estimates for a 12-month UK trading company. No personal data in this module.
export const taxDefaults={year:'2026/27',allowance:12570,taperStart:100000,basicBand:37700,additionalThreshold:125140,incomeBasic:20,incomeHigher:40,incomeAdditional:45,dividendAllowance:500,dividendBasic:10.75,dividendHigher:35.75,dividendAdditional:39.35,niThreshold:12570,niUpper:50270,niBasic:8,niUpperRate:2,employerThreshold:5000,employerRate:15,employmentAllowance:0,ctSmall:19,ctMain:25,ctLower:50000,ctUpper:250000,ctRelief:1.5,associatedCompanies:0,vatThreshold:90000};
export const defaultScenario=()=>({mode:'business',businessTarget:5000,retained:1000,subscriptionShare:75,vatRegistered:true,pricesIncludeVat:true,churn:5,growth:20,ordersPerBuyer:1,crossBuyer:25,productNew:30,conversion:3,adMode:'fixed',adSpend:1000,adVat:0,adReclaim:100,cac:35,feePercent:1.5,feeFixed:0.2,subscriptions:[{name:'Membership',price:29,weight:100,vat:20,refunds:0,cost:2,costVat:20,reclaim:100}],products:[{name:'Average product order',price:35,weight:100,vat:20,refunds:2,cost:16,costVat:20,reclaim:100}],staff:[],fx:{mode:'live',rate:0,date:''},overheads:[{name:'Software & running costs',amount:300,vat:20,reclaim:100,deductible:true}],people:[{name:'James',target:3000,salary:12570,share:50,otherIncome:0,otherDividends:0,ni:true},{name:'Kasia',target:3000,salary:12570,share:50,otherIncome:0,otherDividends:0,ni:true}],tax:{...taxDefaults}});
const positive=n=>Math.max(0,Number(n)||0),pct=n=>positive(n)/100,sum=a=>a.reduce((s,n)=>s+n,0);
export function validateScenario(s){
 if(!s||typeof s!=='object'||Array.isArray(s))throw Error('Choose a valid scenario.');
 if(!['business','personal'].includes(s.mode)||!['fixed','cac'].includes(s.adMode))throw Error('Choose a valid target and advertising mode.');
 for(const k of ['vatRegistered','pricesIncludeVat'])if(typeof s[k]!=='boolean')throw Error('Choose a VAT setting.');
 for(const k of ['businessTarget','retained','subscriptionShare','churn','growth','ordersPerBuyer','crossBuyer','productNew','conversion','adSpend','adVat','adReclaim','cac','feePercent','feeFixed'])if(!Number.isFinite(s[k])||s[k]<0||s[k]>1e8)throw Error('Use positive, finite figures.');
 for(const k of ['subscriptionShare','churn','crossBuyer','productNew','conversion','adVat','adReclaim','feePercent'])if(s[k]>100)throw Error('Percentages must be between 0 and 100.');
 if(s.ordersPerBuyer<1)throw Error('Orders per buyer must be at least one.');
 for(const [key,fields] of [['subscriptions',['price','weight','vat','refunds','cost','costVat','reclaim']],['products',['price','weight','vat','refunds','cost','costVat','reclaim']],['staff',['count','salary','pension']],['overheads',['amount','vat','reclaim']],['people',['target','salary','share','otherIncome','otherDividends']]]){
  if(!Array.isArray(s[key])||s[key].length>30||(key==='people'&&s[key].length!==2))throw Error('Check the scenario rows.');
  for(const r of s[key]){if(!r||typeof r.name!=='string'||!r.name.trim()||r.name.length>100)throw Error('Give each row a short name.');for(const f of fields){if(!Number.isFinite(r[f])||r[f]<0||r[f]>1e8)throw Error('Check the figures in '+r.name+'.');if(['vat','refunds','costVat','reclaim','pension','share'].includes(f)&&r[f]>100)throw Error('Percentages must be between 0 and 100.');}if(key==='overheads'&&typeof r.deductible!=='boolean'||key==='people'&&typeof r.ni!=='boolean')throw Error('Check the row settings.');}
 }
 for(const r of s.staff){if(r.type!==undefined&&!['uk-employee','uk-contractor','overseas-va','overseas-employee'].includes(r.type))throw Error('Choose a staff type.');if(r.rate!==undefined){if(!['GBP','USD'].includes(r.currency)||!['annual','monthly','hourly'].includes(r.payBasis)||typeof r.ukNI!=='boolean')throw Error('Check the staff pay settings.');for(const key of ['rate','hoursPerWeek','weeksPerYear','employerCosts','transferFee'])if(!Number.isFinite(r[key])||r[key]<0||r[key]>1e8)throw Error('Check the staff pay figures.');if(r.hoursPerWeek>168||r.weeksPerYear>53||r.transferFee>100)throw Error('Check hours, paid weeks and transfer fee.');if(typeof r.country!=='string'||r.country.length>100)throw Error('Enter a short staff location.');}}
 if(s.fx!==undefined&&(!['live','manual'].includes(s.fx.mode)||!Number.isFinite(s.fx.rate)||s.fx.rate<0||s.fx.rate>5||typeof s.fx.date!=='string'||s.fx.date.length>20))throw Error('Check the USD to GBP exchange rate.');
 if(Math.abs(sum(s.people.map(p=>p.share))-100)>0.001)throw Error('James and Kasia’s dividend shares must total 100%.');
 if(!s.tax||typeof s.tax.year!=='string'||s.tax.year.length>40)throw Error('Choose the tax assumptions.');
 for(const k of Object.keys(taxDefaults).filter(k=>k!=='year'))if(!Number.isFinite(s.tax[k])||s.tax[k]<0||s.tax[k]>1e8)throw Error('Check the tax assumptions.');
 for(const k of ['incomeBasic','incomeHigher','incomeAdditional','dividendBasic','dividendHigher','dividendAdditional','niBasic','niUpperRate','employerRate','ctSmall','ctMain','ctRelief'])if(s.tax[k]>100)throw Error('Tax rates must be between 0 and 100.');
 if(s.tax.ctUpper<=s.tax.ctLower||s.tax.niUpper<s.tax.niThreshold||s.tax.additionalThreshold<s.tax.basicBand||!Number.isInteger(s.tax.associatedCompanies))throw Error('Check the tax band thresholds.');
 return s;
}
export function personalTax(income,dividends,t=taxDefaults){
 const allowance=Math.max(0,t.allowance-Math.max(0,income+dividends-t.taperStart)/2),non=Math.max(0,income-allowance),div=Math.max(0,dividends-Math.max(0,allowance-income));
 const upper=Math.max(t.basicBand,t.additionalThreshold),bands=[[t.basicBand,t.incomeBasic,t.dividendBasic],[upper,t.incomeHigher,t.dividendHigher],[Infinity,t.incomeAdditional,t.dividendAdditional]];
 let nonTax=0,divTax=0,start=0,zero=Math.min(div,t.dividendAllowance);
 for(const [end,rate,divRate] of bands){nonTax+=Math.max(0,Math.min(non,end)-start)*pct(rate);const amount=Math.max(0,Math.min(non+div,end)-Math.max(non,start));const free=Math.min(zero,amount);divTax+=(amount-free)*pct(divRate);zero-=free;start=end;}
 return {incomeTax:nonTax,dividendTax:divTax,total:nonTax+divTax,allowance};
}
export function personalTakeHome(p,dividends,t){
 const before=personalTax(p.otherIncome,p.otherDividends,t),after=personalTax(p.otherIncome+p.salary,p.otherDividends+dividends,t),ni=p.ni?Math.max(0,Math.min(p.salary,t.niUpper)-t.niThreshold)*pct(t.niBasic)+Math.max(0,p.salary-t.niUpper)*pct(t.niUpperRate):0;
 return {salary:p.salary,dividends,incomeTax:after.incomeTax-before.incomeTax,dividendTax:after.dividendTax-before.dividendTax,ni,net:p.salary+dividends-(after.total-before.total)-ni};
}
export function corporationTax(profit,t){
 const p=Math.max(0,profit),factor=1+t.associatedCompanies,lower=t.ctLower/factor,upper=t.ctUpper/factor;
 return p<=lower?p*pct(t.ctSmall):p>=upper?p*pct(t.ctMain):Math.max(p*pct(t.ctSmall),p*pct(t.ctMain)-(upper-p)*pct(t.ctRelief));
}
export function inverse(fn,target,max=1e10){if(fn(0)>=target)return 0;let hi=1;while(hi<max&&fn(hi)<target)hi*=2;if(fn(Math.min(hi,max))<target)return null;hi=Math.min(hi,max);let lo=0;for(let i=0;i<75;i++){const mid=(lo+hi)/2;if(fn(mid)>=target)hi=mid;else lo=mid;}return hi;}
function cost(amount,vat,reclaim,registered){const input=amount-amount/(1+pct(vat)),credit=registered?input*pct(reclaim):0;return {net:amount-credit,credit};}
function unit(rows,s){const total=sum(rows.map(r=>r.weight));if(total<=0)return null;return rows.reduce((a,r)=>{const w=r.weight/total,gross=s.pricesIncludeVat?r.price:r.price*(s.vatRegistered?1+pct(r.vat):1),net=s.vatRegistered?gross/(1+pct(r.vat)):gross,received=gross*(1-pct(r.refunds)),sales=net*(1-pct(r.refunds)),c=cost(r.cost,r.costVat,r.reclaim,s.vatRegistered);return {gross:a.gross+w*received,sales:a.sales+w*sales,cost:a.cost+w*c.net,vat:a.vat+w*(received-sales-c.credit),fees:a.fees+w*(gross*pct(s.feePercent)+s.feeFixed)};},{gross:0,sales:0,cost:0,vat:0,fees:0});}
export function staffCost(r,t,usdGbp=0){
 const modern=r.rate!==undefined,annual=modern?r.rate*(r.payBasis==='hourly'?r.hoursPerWeek*r.weeksPerYear:r.payBasis==='monthly'?12:1):r.salary,gbp=annual*(r.currency==='USD'?usdGbp:1),count=r.count,ni=modern?r.ukNI:r.type===undefined||r.type==='uk-employee';
 return {pay:gbp*count,ni:ni?count*Math.max(0,gbp-t.employerThreshold)*pct(t.employerRate):0,pension:gbp*count*pct(r.pension),extras:modern?count*(r.employerCosts*12+gbp*pct(r.transferFee)):0};
}
export function calculate(s){
 validateScenario(s);const t=s.tax,sub=unit(s.subscriptions,s),product=unit(s.products,s),share=pct(s.subscriptionShare);
 if(share>0&&(!sub||sub.sales<=0)||share<1&&(!product||product.sales<=0))return {error:'Add a positive price and mix weight for each income stream you use.'};
 if(s.staff.some(r=>r.currency==='USD'&&r.count>0)&&!(s.fx?.rate>0))return {error:'Fetch the USD to GBP rate or enter a manual rate to calculate dollar staff costs.'};
 const staff=s.staff.map(r=>staffCost(r,t,s.fx?.rate||0));
 const employer=s.people.reduce((n,p)=>n+Math.max(0,p.salary-t.employerThreshold)*pct(t.employerRate),0)+sum(staff.map(r=>r.ni));
 const employerNI=Math.max(0,employer-t.employmentAllowance)/12,salaries=(sum(s.people.map(p=>p.salary))+sum(staff.map(r=>r.pay)))/12,pensions=sum(staff.map(r=>r.pension))/12,staffExtras=sum(staff.map(r=>r.extras))/12;
 const overheadRows=s.overheads.map(r=>({...cost(r.amount,r.vat,r.reclaim,s.vatRegistered),deductible:r.deductible})),overheads=sum(overheadRows.map(r=>r.net)),disallowed=sum(overheadRows.filter(r=>!r.deductible).map(r=>r.net)),fixed=salaries+employerNI+pensions+staffExtras+overheads;
 let totalDividends=0;if(s.mode==='personal'){
  const required=s.people.map(p=>p.share===0?(personalTakeHome(p,0,t).net+0.001>=p.target*12?0:null):inverse(div=>personalTakeHome(p,div*pct(p.share),t).net,p.target*12));
  if(required.some(n=>n===null))return {error:'A take-home target cannot be reached with the current salary and dividend shares.'};totalDividends=Math.max(...required);
 }
 const target=s.mode==='personal'?s.retained+totalDividends/12:s.businessTarget;
 function at(revenue){const subscribers=share?revenue*share/sub.sales:0,orders=share<1?revenue*(1-share)/product.sales:0,buyers=orders/s.ordersPerBuyer,overlap=Math.min(subscribers,buyers*pct(s.crossBuyer)),unique=subscribers+buyers-overlap,newSubscribers=share?subscribers*pct(s.churn)+s.growth:0,newBuyers=Math.max(0,buyers-overlap)*pct(s.productNew),acquisitions=newSubscribers+newBuyers,adGross=s.adMode==='cac'?acquisitions*s.cac:s.adSpend,adCost=cost(adGross,s.adVat,s.adReclaim,s.vatRegistered),ads=adCost.net,variable=subscribers*((sub?.cost||0)+(sub?.fees||0))+orders*((product?.cost||0)+(product?.fees||0)),profit=revenue-variable-fixed-ads,ct=corporationTax((profit+disallowed)*12,t)/12,afterTax=profit-ct;
  return {revenue,subscribers,orders,buyers,unique,newSubscribers,newBuyers,acquisitions,leads:s.conversion>0?acquisitions/pct(s.conversion):null,ads,variable,profit,corporationTax:ct,afterTax,gross:subscribers*(sub?.gross||0)+orders*(product?.gross||0),vat:subscribers*(sub?.vat||0)+orders*(product?.vat||0)-sum(overheadRows.map(r=>r.credit))-adCost.credit,fees:subscribers*(sub?.fees||0)+orders*(product?.fees||0),productCosts:subscribers*(sub?.cost||0)+orders*(product?.cost||0)};
 }
 const revenue=inverse(r=>at(r).afterTax,target);if(revenue===null)return {error:'These prices and costs cannot fund the target. Increase margins, reduce costs or change the sales mix.'};const r=at(revenue),warnings=[];
 if(!s.vatRegistered&&r.revenue*12>t.vatThreshold)warnings.push('Annualised taxable sales exceed the VAT registration threshold. Check the rolling 12-month and next-30-day rules, then model VAT registration.');
 if(s.tax.employmentAllowance>0)warnings.push('Employment Allowance is included: confirm eligibility and the unused amount with your accountant.');
 if(s.adMode==='fixed'&&r.acquisitions>0&&s.adSpend<r.acquisitions*s.cac)warnings.push('Fixed ad spend is below the acquisition budget implied by your cost per customer. The sales target is not a forecast of achievable demand.');
 if(s.conversion===0&&r.acquisitions>0)warnings.push('Enter a conversion rate to estimate leads needed.');
 if(!s.pricesIncludeVat&&!s.vatRegistered)warnings.push('VAT is off, so entered prices are charged as entered.');
 if(s.mode==='business'&&s.retained>r.afterTax)warnings.push('The profit target is below the company reserve you want to retain. No dividends are available in this plan.');
 const distributable=s.mode==='personal'?totalDividends:Math.max(0,r.afterTax-s.retained)*12,people=s.people.map(p=>({...p,...personalTakeHome(p,distributable*pct(p.share),t)}));
 return {...r,target,salaries,employerNI,pensions,staffExtras,overheads,fixed,disallowed,totalDividends:distributable,retained:r.afterTax-distributable/12,people,warnings,subscriptionUnit:sub,productUnit:product,breakEven:inverse(n=>at(n).afterTax,0),subscriptionRows:s.subscriptions.map(row=>({name:row.name,count:r.subscribers*row.weight/(sum(s.subscriptions.map(x=>x.weight))||1)})),productRows:s.products.map(row=>({name:row.name,count:r.orders*row.weight/(sum(s.products.map(x=>x.weight))||1)}))};
}

