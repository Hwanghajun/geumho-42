// 금호강 현장날씨 스냅샷 생성 (GitHub Actions에서 매시간 실행)
import fs from 'fs';
const WXM=[['ecmwf_ifs025','유럽 ECMWF'],['gfs_seamless','미국 NOAA'],['jma_seamless','일본 JMA'],['icon_seamless','독일 DWD'],['ukmo_seamless','영국 UKMO'],['cma_grapes_global','중국 CMA']];
const wxCat=c=>c==null?-1:c<=1?0:c<=3?1:c<50?2:(c>=71&&c<=77)||c===85||c===86?4:c>=95?5:3;
const avg=a=>{a=a.filter(v=>v!=null);return a.length?a.reduce((s,v)=>s+v,0)/a.length:null};
function wxEns(x,hi){/* x: one location response with model-suffixed hourly/daily */
  const h=x.hourly,d=x.daily,ms=WXM.map(m=>m[0]).filter(m=>h['temperature_2m_'+m]&&h['temperature_2m_'+m][hi]!=null);
  if(!ms.length)return null;
  const vote=cs=>{const n=[0,0,0,0,0,0];cs.forEach(c=>{const k=wxCat(c);if(k>=0)n[k]++});const wet=n[3]+n[4]+n[5];
    if(wet*2>=cs.length){const k=n[5]>n[3]&&n[5]>=n[4]?5:n[4]>n[3]?4:3;return [k===5?95:k===4?73:63,wet]}
    return [n[0]>n[1]+n[2]?0:n[2]>n[1]?45:3,wet]};
  const [c,wet]=vote(ms.map(m=>h['weather_code_'+m][hi]));
  const r={t:avg(ms.map(m=>h['temperature_2m_'+m][hi])),c,wet,n:ms.length,pr:avg(ms.map(m=>h['precipitation_'+m][hi])),w:avg(ms.map(m=>h['wind_speed_10m_'+m][hi])),d:[]};
  d.time.forEach((_,i)=>{const dm=WXM.map(m=>m[0]).filter(m=>d['temperature_2m_max_'+m]&&d['temperature_2m_max_'+m][i]!=null);
    const ps=dm.map(m=>d['precipitation_sum_'+m][i]).filter(v=>v!=null),rn=ps.filter(v=>v>=1).length;let [dc]=vote(dm.map(m=>d['weather_code_'+m][i]));if(rn*2<dm.length&&wxCat(dc)>=3)dc=3;
    r.d.push({c:dc,mx:avg(dm.map(m=>d['temperature_2m_max_'+m][i])),mn:avg(dm.map(m=>d['temperature_2m_min_'+m][i])),ps:avg(ps),lo:ps.length?Math.min(...ps):null,hi:ps.length?Math.max(...ps):null,rn,n:dm.length})});
  const per=(day1,h0,h1)=>{const ix=h.time.map((t,i)=>t.startsWith(day1)&&+t.slice(11,13)>=h0&&+t.slice(11,13)<h1?i:-1).filter(i=>i>=0);
    const pm=WXM.map(m=>m[0]).filter(m=>h['temperature_2m_'+m]&&ix.some(i=>h['temperature_2m_'+m][i]!=null));
    const mc=pm.map(m=>{const cs=ix.map(i=>h['weather_code_'+m][i]).filter(v=>v!=null);return cs.reduce((a,c)=>wxCat(c)>wxCat(a)?c:a,cs[0])});
    const ps=pm.map(m=>ix.reduce((s,i)=>s+(h['precipitation_'+m][i]||0),0)),ts=pm.flatMap(m=>ix.map(i=>h['temperature_2m_'+m][i]).filter(v=>v!=null));
    let [pc]=vote(mc);const prn=ps.filter(v=>v>=0.5).length;if(prn*2<pm.length&&wxCat(pc)>=3)pc=3;return {c:pc,mx:ts.length?Math.max(...ts):null,mn:ts.length?Math.min(...ts):null,ps:avg(ps),lo:ps.length?Math.min(...ps):null,hi:ps.length?Math.max(...ps):null,rn:ps.filter(v=>v>=0.5).length,n:pm.length}};
  r.am=per(d.time[1],6,12);r.pm=per(d.time[1],12,18);r.tam=per(d.time[0],6,12);r.tpm=per(d.time[0],12,18);
  return r}
const keys=JSON.parse(fs.readFileSync(new URL('./keys.json',import.meta.url)));
const r1=v=>v==null?null:Math.round(v*10)/10;
const P=q=>q?[q.c,r1(q.mx),r1(q.mn),r1(q.ps),r1(q.lo),r1(q.hi),q.rn,q.n]:null;
const now=new Date(Date.now()+9*3600e3).toISOString().slice(0,13)+':00';
const W={},T2={};let T='';
for(let s=0;s<keys.length;s+=32){
  const ks=keys.slice(s,s+32),ll=ks.map(k=>k.split('_').map(v=>(+v*0.05).toFixed(3)));
  const u='https://api.open-meteo.com/v1/forecast?latitude='+ll.map(x=>x[0]).join(',')+'&longitude='+ll.map(x=>x[1]).join(',')+'&hourly=temperature_2m,weather_code,precipitation,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FSeoul&forecast_days=3&wind_speed_unit=ms&models='+WXM.map(m=>m[0]).join(',');
  let j;for(let a=0;a<3;a++){try{const r=await fetch(u);if(r.ok){j=await r.json();break}}catch(e){}await new Promise(r=>setTimeout(r,5000))}
  if(!j)continue;if(!Array.isArray(j))j=[j];
  const hi=Math.max(0,j[0].hourly.time.indexOf(now));T=j[0].hourly.time[hi];
  j.forEach((x,i)=>{const e=wxEns(x,hi);if(!e)return;W[ks[i]]=[r1(e.t),e.c,e.n,r1(e.pr),r1(e.w),...e.d.slice(0,3).map(P),P(e.am),P(e.pm)];T2[ks[i]]=[P(e.tam),P(e.tpm)]});
}
if(!Object.keys(W).length){console.error('no data');process.exit(1)}
fs.writeFileSync(new URL('./wx.json',import.meta.url),JSON.stringify({t:T,w:W,t2:T2}));
console.log('ok',T,Object.keys(W).length);
