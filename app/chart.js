/* Clone Sound — generación de charts (.chart / song.ini) a partir del análisis */
(function(root){
'use strict';
const RES=192;
const DIFFS=['expert','hard','medium','easy'];
const DIFF_SEC={expert:'Expert',hard:'Hard',medium:'Medium',easy:'Easy'};
const INST_SEC={guitar:'Single',bass:'DoubleBass',drums:'Drums'};
const CH_AUDIO=['mp3','ogg','opus','wav'];
function bsearch(arr,v,key){let lo=0,hi=arr.length;while(lo<hi){const m=(lo+hi)>>1;if(key(arr[m])<v)lo=m+1;else hi=m;}return lo;}

/* ---------- mapa de tempo ---------- */
function makeTempoMap(beatsIn,downPhase,dur,shift){
  let b=beatsIn.map(t=>t+shift).filter((t,i,a)=>i===0||t>a[i-1]);
  if(b.length<2)b=[0.5,1.0];
  let k=downPhase;const p0=b[1]-b[0];
  while(b[0]-p0>0){b.unshift(b[0]-p0);k++;}
  while(b.length>2&&b[0]<=0){b.shift();k--;}
  if(b[0]<0.3*(b[1]-b[0])&&b.length>2){b.shift();k--;}
  const pe=b[b.length-1]-b[b.length-2];
  while(b[b.length-1]<dur+4)b.push(b[b.length-1]+pe);
  const m=((k%4)+4)%4,firstDown=RES*(m+1);
  const ts=[{tick:0,num:1}];if(m>0)ts.push({tick:RES,num:m});ts.push({tick:firstDown,num:4});
  const tempos=[{tick:0,bpm:60/b[0]}];
  for(let j=0;j+1<b.length;j++)tempos.push({tick:(j+1)*RES,bpm:60/(b[j+1]-b[j])});
  function timeToBeat(t){
    if(t<b[0])return t/b[0];
    let j=bsearch(b,t,v=>v)-1;if(j<0)j=0;if(j>=b.length-1)j=b.length-2;
    return j+1+(t-b[j])/(b[j+1]-b[j]);
  }
  function tickToTime(tick){
    const beat=tick/RES;if(beat<1)return beat*b[0];
    let j=Math.floor(beat)-1;if(j>b.length-2)j=b.length-2;
    return b[j]+(beat-1-j)*(b[j+1]-b[j]);
  }
  return {b,firstDown,ts,tempos,timeToBeat,timeToTick:t=>timeToBeat(t)*RES,tickToTime,endTick:Math.ceil(timeToBeat(dur)*RES)};
}

/* ---------- utilidades de notas ---------- */
function thresholdFor(list,nps,floor){
  if(!list.length)return 1e9;
  const span=list[list.length-1].t-list[0].t+1,want=Math.max(1,Math.round(nps*span));
  const s=list.map(o=>o.s).sort((a,b)=>b-a);
  return Math.max(floor,s[Math.min(s.length-1,want-1)]);
}
function enforceGap(notes,gap){
  const out=[];
  for(const n of notes){const p=out[out.length-1];
    if(p&&n.tick-p.tick<gap){if(n.s>p.s)out[out.length-1]=n;}else out.push(n);}
  return out;
}

/* ---------- asignación de trastes ----------
   Como un charter humano: dentro de cada frase, la misma nota va siempre al mismo traste,
   si la melodía sube se va a la derecha y si baja a la izquierda; los saltos grandes
   se reflejan con saltos de 2 trastes; las frases agudas se colocan más a la derecha. */
function fillPitch(notes){
  let last=NaN;
  for(const n of notes){if(!isNaN(n.p))last=n.p;else n.p=last;}
  let nxt=NaN;
  for(let i=notes.length-1;i>=0;i--){if(!isNaN(notes[i].p))nxt=notes[i].p;else notes[i].p=isNaN(nxt)?60:nxt;}
  // corrige saltos de octava aislados (errores típicos de detección)
  for(let i=1;i<notes.length-1;i++){
    const a=notes[i-1].p,c=notes[i+1].p,p=notes[i].p;
    if(Math.abs(a-c)<=4){const m=(a+c)/2;if(p-m>=10)notes[i].p-=12;else if(m-p>=10)notes[i].p+=12;}
  }
}
function phraseLanes(notes){
  if(!notes.length)return;
  fillPitch(notes);
  const phrases=[];let cur=[];
  for(const n of notes){
    const last=cur[cur.length-1];
    if(cur.length&&(n.tick-last.tick>=RES*1.5||n.tick-cur[0].tick>=RES*8)){phrases.push(cur);cur=[];}
    cur.push(n);
  }
  if(cur.length)phrases.push(cur);
  // una frase con más de 5 notas distintas se divide para no juntar notas distintas en un traste
  const distinct=ph=>new Set(ph.map(n=>Math.round(n.p))).size;
  const split=ph=>{
    if(distinct(ph)<=5||ph.length<4)return [ph];
    const m=ph.length>>1;let h=m;
    for(let d=0;d<m-1;d++){
      if(Math.round(ph[m+d].p)!==Math.round(ph[m+d-1].p)){h=m+d;break;}
      if(Math.round(ph[m-d].p)!==Math.round(ph[m-d-1].p)){h=m-d;break;}
    }
    return [...split(ph.slice(0,h)),...split(ph.slice(h))];
  };
  const parts=phrases.flatMap(split);
  const times=notes.map(n=>n.t);
  let prev=null;
  for(const ph of parts){
    const D=[...new Set(ph.map(n=>Math.round(n.p)))].sort((a,b)=>a-b);
    let pos=[0];
    for(let i=1;i<D.length;i++)pos.push(pos[i-1]+(D[i]-D[i-1]>=5?2:1));
    if(pos[pos.length-1]>4)pos=D.length<=5?D.map((_,i)=>i):D.map((_,i)=>Math.round(i*4/(D.length-1)));
    const span=pos[pos.length-1],laneOf=n=>pos[D.indexOf(Math.round(n.p))];
    // posición base: frases agudas a la derecha, graves a la izquierda (según el entorno de ±20 s)
    const mid=ph.reduce((s,n)=>s+n.p,0)/ph.length;
    const a=bsearch(times,ph[0].t-20,v=>v),z=bsearch(times,ph[ph.length-1].t+20,v=>v);
    let below=0,tot=0;for(let i=a;i<z;i++){tot++;if(notes[i].p<mid)below++;else if(notes[i].p===mid)below+=0.5;}
    const r=tot?below/tot:0.5;
    let off=Math.round((4-span)*r);
    // enlace con la frase anterior: respetar subida/bajada/repetición entre frases seguidas
    if(prev&&ph[0].tick-prev.tick<=RES*2){
      const d=Math.round(ph[0].p)-Math.round(prev.p),l0=laneOf(ph[0]);
      const ok=o=>{const l=l0+o;return d===0?l===prev.lane:d>0?l>prev.lane:l<prev.lane;};
      let best=null;
      for(let o=0;o<=4-span;o++)if(ok(o)&&(best===null||Math.abs(o-off)<Math.abs(best-off)))best=o;
      if(best!==null)off=best;
    }
    for(const n of ph){n.lane=Math.max(0,Math.min(4,laneOf(n)+off));n.chord=[n.lane];}
    prev=ph[ph.length-1];
  }
}
/* Asignación por movimiento: cada nota se mueve respecto a la anterior igual que el tono
   (sube → derecha, baja → izquierda, igual → mismo traste; salto grande → 2 trastes).
   Un "imán" suave según la altura relativa evita quedarse pegado en los extremos. */
function motionLanes(notes){
  if(!notes.length)return;
  fillPitch(notes);
  const times=notes.map(n=>n.t);
  const rankLane=i=>{const n=notes[i],a=bsearch(times,n.t-8,v=>v),z=bsearch(times,n.t+8,v=>v);
    let below=0;for(let k=a;k<z;k++){if(notes[k].p<n.p)below++;else if(notes[k].p===n.p)below+=0.5;}return below/Math.max(1,z-a)*4;};
  let lane=Math.round(rankLane(0));
  for(let i=0;i<notes.length;i++){
    const n=notes[i];
    if(i>0){
      const prev=notes[i-1],d=Math.round(n.p)-Math.round(prev.p),gap=n.tick-prev.tick,target=rankLane(i);
      if(gap>=RES*4){lane=Math.round(target);}               // tras una pausa larga, recolocar
      else if(d!==0){
        let step=Math.abs(d)>=5?2:1;
        const dir=Math.sign(d);
        // si va hacia el lado donde "debería" estar, puede dar el paso completo; si no, solo 1
        if((target-lane)*dir<0)step=1;
        let nl=lane+dir*step;
        if(nl>4||nl<0){ // en el borde: mover toda la mano no es posible, así que se rebota el anterior
          nl=Math.max(0,Math.min(4,nl));
          if(nl===lane)nl=lane-dir; // evita repetir traste cuando el tono cambia
        }
        lane=nl;
      }
    }
    n.lane=lane;n.chord=[lane];
  }
}
function melodicExpert(onsets,tm,cfg){
  if(!onsets.length)return [];
  const thr=thresholdFor(onsets,cfg.nps,cfg.floor);
  let notes=[];
  for(const o of onsets){
    if(o.s<thr)continue;
    const bp=tm.timeToBeat(o.t),qd=Math.round(bp*cfg.div)/cfg.div,e4=Math.abs(bp-qd);
    let q=qd;
    if(cfg.triplets){const q3=Math.round(bp*3)/3,e3=Math.abs(bp-q3);if(e3<e4*0.5&&e4>0.09)q=q3;}
    notes.push({tick:Math.round(q*RES),s:o.s,p:o.p,t:o.t,susT:o.t+o.sus});
  }
  notes.sort((a,b)=>a.tick-b.tick||b.s-a.s);
  notes=enforceGap(notes,cfg.minGap);
  (cfg.laneMode==="phrase"?phraseLanes:motionLanes)(notes);
  if(cfg.chords&&notes.length>8){
    const ss=notes.map(n=>n.s).sort((a,b)=>b-a);
    const t10=ss[Math.floor(ss.length*0.10)],t4=ss[Math.floor(ss.length*0.04)];
    notes.forEach((n,i)=>{
      const pg=i>0?n.tick-notes[i-1].tick:1e9,ng=i<notes.length-1?notes[i+1].tick-n.tick:1e9;
      if(n.s>=t10&&n.tick%(RES/2)===0&&pg>=RES/2&&ng>=RES/2){
        const L=n.lane;
        if(n.s>=t4)n.chord=L+2<=4?[L,L+2]:[L-2,L];else n.chord=L<4?[L,L+1]:[L-1,L];
      }
    });
  }
  return notes;
}
/* Repetición de patrones: si un compás suena igual (mismas notas por tiempo y ritmo parecido)
   que uno anterior, se le copian exactamente sus notas, como hace un charter humano. */
function repeatPatterns(notes,tm,an){
  if(!an.chroma||!notes.length)return notes;
  const ms=[];for(let t=tm.firstDown;t<tm.endTick;t+=RES*4)ms.push(t);
  const rate=an.chromaRate,C=an.chroma,nC=C.length/12;
  const feat=ms.map(m=>{const v=new Float32Array(48);
    for(let q=0;q<4;q++){const a=Math.floor(tm.tickToTime(m+q*RES)*rate),z=Math.max(a+1,Math.floor(tm.tickToTime(m+(q+1)*RES)*rate));
      for(let c=a;c<z&&c<nC;c++)for(let k=0;k<12;k++)v[q*12+k]+=C[c*12+k];}
    let n=0;for(const x of v)n+=x*x;n=Math.sqrt(n)||1;for(let i=0;i<48;i++)v[i]/=n;return v;});
  const inM=ms.map(m=>{const a=bsearch(notes,m,n=>n.tick),z=bsearch(notes,m+RES*4,n=>n.tick);return notes.slice(a,z);});
  const slots=inM.map((arr,i)=>new Set(arr.map(n=>Math.round((n.tick-ms[i])/(RES/4)))));
  const cos=(a,b)=>{let s=0;for(let i=0;i<48;i++)s+=a[i]*b[i];return s;};
  const jac=(a,b)=>{if(!a.size&&!b.size)return 1;let i=0;for(const x of a)if(b.has(x))i++;return i/(a.size+b.size-i);};
  const canon=[],src=new Array(ms.length).fill(-1);
  for(let i=0;i<ms.length;i++){
    if(inM[i].length<2){continue;}
    let best=-1,bs=0;
    for(const k of canon){const s=cos(feat[i],feat[k]);if(s>=0.975&&jac(slots[i],slots[k])>=0.75&&s>bs){bs=s;best=k;}}
    if(best>=0)src[i]=best;else canon.push(i);
  }
  const out=[];
  for(let i=0;i<ms.length;i++){
    if(src[i]<0){out.push(...inM[i]);continue;}
    const k=src[i],sh=ms[i]-ms[k];
    for(const n of inM[k]){
      const tick=n.tick+sh,c={...n,tick,t:tm.tickToTime(tick)};if(n.chord)c.chord=[...n.chord];
      if(n.susT!=null)c.susT=tm.tickToTime(tm.timeToTick(n.susT)+sh);
      if(n.pads)c.pads=[...n.pads];
      out.push(c);
    }
  }
  // notas antes del primer compás
  const before=notes.filter(n=>n.tick<(ms[0]??Infinity));
  return before.concat(out).sort((a,b)=>a.tick-b.tick);
}
function applySustains(notes,tm,on){
  for(let i=0;i<notes.length;i++){
    const n=notes[i];n.len=0;
    if(!on||n.susT==null)continue;
    const end=Math.round(tm.timeToTick(n.susT));
    const avail=(i<notes.length-1?notes[i+1].tick:tm.endTick)-n.tick-RES/4;
    const len=Math.min(end-n.tick,avail);
    if(len>=RES*0.75)n.len=Math.floor(len/(RES/8))*(RES/8);
  }
}
function reduceGeneric(src,grid,minGap,keep){
  const cand=src.map(n=>({n,pri:(n.tick%grid===0?10:0)+n.s})).sort((a,b)=>b.pri-a.pri);
  const acc=[];
  for(const c of cand){
    const i=bsearch(acc,c.n.tick,v=>v.tick);
    if(i<acc.length&&acc[i].tick-c.n.tick<minGap)continue;
    if(i>0&&c.n.tick-acc[i-1].tick<minGap)continue;
    acc.splice(i,0,c.n);
  }
  let out=acc;
  if(keep<1&&out.length){const lim=Math.round(src.length*keep);
    if(out.length>lim){const thr=[...out].sort((a,b)=>b.s-a.s)[lim-1].s;out=out.filter(n=>n.s>=thr);}}
  return out.map(n=>({...n}));
}
function reduceMelodic(ex,tm,o,grid,minGap,keep,nl,maxChord){
  const map=l=>Math.round(l*(nl-1)/4);
  const out=reduceGeneric(ex,grid,minGap,keep).map(n=>{
    let ch=[...new Set(n.chord.map(map))].sort((a,b)=>a-b);
    if(maxChord===1||ch.length===1)ch=[map(n.lane)];else if(ch.length>maxChord)ch=[ch[0],ch[ch.length-1]];
    return {...n,lane:map(n.lane),chord:ch};
  });
  applySustains(out,tm,o.sustains);
  return out;
}
function genGuitar(an,tm,o){
  const d=o.density;
  let ex=melodicExpert(an.gtr,tm,{nps:1.6+d*0.62,div:4,triplets:true,minGap:RES/4,chords:o.chords,floor:0.05});
  if(o.repeat!==false)ex=repeatPatterns(ex,tm,an);
  applySustains(ex,tm,o.sustains);
  return {expert:ex,hard:reduceMelodic(ex,tm,o,RES/2,RES/2,1,5,2),medium:reduceMelodic(ex,tm,o,RES,RES,1,4,2),easy:reduceMelodic(ex,tm,o,RES,RES*2,1,3,1)};
}
function genBass(an,tm,o){
  const d=o.density;
  let ex=melodicExpert(an.bass,tm,{nps:0.9+d*0.38,div:2,triplets:false,minGap:RES/2,chords:false,floor:0.06});
  if(o.repeat!==false)ex=repeatPatterns(ex,tm,an);
  applySustains(ex,tm,o.sustains);
  return {expert:ex,hard:reduceMelodic(ex,tm,o,RES/2,RES/2,0.75,5,1),medium:reduceMelodic(ex,tm,o,RES,RES,1,4,1),easy:reduceMelodic(ex,tm,o,RES,RES*2,1,3,1)};
}
function genDrums(an,tm,o){
  const d=o.density,on=an.drums,thr=thresholdFor(on,2+d*0.75,0.06),byTick=new Map();
  for(const h of on){
    if(h.s<thr)continue;
    const tick=Math.round(tm.timeToBeat(h.t)*4)*(RES/4);
    let ev=byTick.get(tick);if(!ev){ev={tick,s:0,pads:new Set(),t:h.t};byTick.set(tick,ev);}
    ev.s=Math.max(ev.s,h.s);
    if(h.k)ev.pads.add(0);if(h.sn)ev.pads.add(1);if(h.h)ev.pads.add(2);if(h.c)ev.pads.add(4);
  }
  const fix=(ev,allowed)=>{let p=[...ev.pads].filter(x=>allowed.includes(x));
    if(p.includes(1)&&p.includes(2)&&p.includes(4))p=p.filter(x=>x!==2);return {...ev,pads:p.sort()};};
  let ex=[...byTick.values()].sort((a,b)=>a.tick-b.tick).map(e=>fix(e,[0,1,2,3,4])).filter(e=>e.pads.length);
  if(o.repeat!==false)ex=repeatPatterns(ex,tm,an);
  const hard=reduceGeneric(ex,RES/2,RES/2,1);
  const medium=reduceGeneric(ex,RES,RES/2,1).map(e=>(e.tick%RES!==0?{...e,pads:e.pads.filter(p=>p===0)}:e)).filter(e=>e.pads.length);
  const easy=reduceGeneric(ex.map(e=>fix(e,[0,1])).filter(e=>e.pads.length),RES,RES,1);
  return {expert:ex,hard,medium,easy};
}
function measureTicks(tm){const out=[];for(let t=tm.firstDown;t<tm.endTick;t+=RES*4)out.push(t);return out;}
function makeSections(tm,an,dur){
  const ms=measureTicks(tm),blocks=[];
  for(let i=0;i<ms.length;i+=4){
    const t0=tm.tickToTime(ms[i]),t1=Math.min(dur,tm.tickToTime(ms[i]+RES*16));
    const f0=Math.max(0,Math.floor(t0*an.fps)),f1=Math.min(an.rms.length,Math.ceil(t1*an.fps));
    let s=0;for(let f=f0;f<f1;f++)s+=an.rms[f];
    blocks.push({tick:ms[i],t:t0,e:f1>f0?s/(f1-f0):0});
  }
  if(!blocks.length)return {sections:[],preview:0};
  const med=[...blocks.map(b=>b.e)].sort((a,b)=>a-b)[blocks.length>>1]||1;
  const cat=e=>e<0.7*med?'Puente':e>1.2*med?'Coro':'Verso';
  const sections=[{tick:0,name:'Intro'}],count={};let lastCat=null,since=0;
  blocks.forEach((b,i)=>{
    if(i===0){lastCat=cat(b.e);return;}
    since++;const c=cat(b.e);
    if((c!==lastCat&&since>=2)||since>=4){count[c]=(count[c]||0)+1;sections.push({tick:b.tick,name:c+' '+count[c]});lastCat=c;since=0;}
  });
  let best=blocks[0];for(const b of blocks)if(b.t>dur*0.15&&b.t<dur*0.85&&b.e>best.e)best=b;
  return {sections,preview:Math.round(best.t*1000)};
}
function spPhrases(tm,notes){
  const ms=measureTicks(tm),out=[];
  for(let i=3;i<ms.length;i+=12){const a=ms[i],z=a+RES*8;
    if(bsearch(notes,z,n=>n.tick)-bsearch(notes,a,n=>n.tick)>=3)out.push({tick:a,len:RES*8});}
  return out;
}
function generateChart(an,o,dur){
  const useConst=o.tempo==='fixed'||(o.tempo==='auto'&&an.constSd<0.018);
  const tm=makeTempoMap(useConst?an.beatsConst:an.beats,an.downPhase,dur,(o.shift||0)/1000);
  const tracks={};
  if(o.guitar)tracks.guitar=genGuitar(an,tm,o);
  if(o.bass)tracks.bass=genBass(an,tm,o);
  if(o.drums)tracks.drums=genDrums(an,tm,o);
  const sp={};
  for(const k in tracks){sp[k]={};for(const d of DIFFS){
    const arr=tracks[k][d];
    arr.forEach(n=>{n.time=tm.tickToTime(n.tick);n.tEnd=n.len?tm.tickToTime(n.tick+n.len):n.time;});
    sp[k][d]=spPhrases(tm,arr);
  }}
  const sec=makeSections(tm,an,dur);
  const rate=arr=>{if(!arr||arr.length<2)return 0;const nps=arr.length/Math.max(1,arr[arr.length-1].time-arr[0].time);return Math.max(0,Math.min(6,Math.round((nps-1)/1.1)));};
  return {tm,useConst,tracks,sp,sections:sec.sections,previewMs:sec.preview,
    diff:{guitar:tracks.guitar?rate(tracks.guitar.expert):-1,bass:tracks.bass?rate(tracks.bass.expert):-1,drums:tracks.drums?rate(tracks.drums.expert):-1}};
}

/* ---------- escritura de archivos ---------- */
function audioName(s){return CH_AUDIO.includes(s.ext)?'song.'+s.ext:'song.wav';}
function chartText(s){
  const c=s.chart,q=v=>String(v??'').replace(/"/g,"'"),L=[];
  L.push('[Song]','{',`  Name = "${q(s.title)}"`,`  Artist = "${q(s.artist)}"`,`  Charter = "${q(s.charter)}"`,
    `  Album = "${q(s.album)}"`,`  Year = "${s.year?', '+q(s.year):''}"`,'  Offset = 0',`  Resolution = ${RES}`,
    '  Player2 = bass','  Difficulty = 0',`  PreviewStart = ${(c.previewMs/1000).toFixed(2)}`,'  PreviewEnd = 0',
    `  Genre = "${q(s.genre)}"`,'  MediaType = "cd"',`  MusicStream = "${audioName(s)}"`,'}');
  const sync=[];
  c.tm.ts.forEach(t=>sync.push([t.tick,0,`TS ${t.num}`]));
  let lastB=-1;
  c.tm.tempos.forEach(t=>{const v=Math.round(t.bpm*1000);if(v!==lastB){sync.push([t.tick,1,`B ${v}`]);lastB=v;}});
  sync.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  L.push('[SyncTrack]','{',...sync.map(x=>`  ${x[0]} = ${x[2]}`),'}');
  L.push('[Events]','{',...c.sections.map(x=>`  ${x.tick} = E "section ${q(x.name)}"`),`  ${c.tm.endTick} = E "end"`,'}');
  for(const inst of ['guitar','bass','drums']){
    const tr=c.tracks[inst];if(!tr)continue;
    for(const d of DIFFS){
      const arr=tr[d];if(!arr.length)continue;
      const lines=[];
      if(inst==='drums')arr.forEach(e=>e.pads.forEach(p=>{lines.push([e.tick,0,`N ${p} 0`]);if(p===2)lines.push([e.tick,0,'N 66 0']);if(p===4)lines.push([e.tick,0,'N 68 0']);}));
      else arr.forEach(n=>n.chord.forEach(l=>lines.push([n.tick,0,`N ${l} ${n.len||0}`])));
      c.sp[inst][d].forEach(p=>lines.push([p.tick,1,`S 2 ${p.len}`]));
      lines.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      L.push(`[${DIFF_SEC[d]}${INST_SEC[inst]}]`,'{',...lines.map(x=>`  ${x[0]} = ${x[2]}`),'}');
    }
  }
  return L.join('\r\n')+'\r\n';
}
function iniText(s){
  const c=s.chart,v=x=>String(x??'').replace(/[\r\n]/g,' ');
  return ['[song]',`name = ${v(s.title)}`,`artist = ${v(s.artist)}`,`album = ${v(s.album)}`,`genre = ${v(s.genre)}`,
    `year = ${v(s.year)}`,`charter = ${v(s.charter)}`,`song_length = ${Math.round(s.duration*1000)}`,
    `preview_start_time = ${c.previewMs}`,'diff_band = -1',`diff_guitar = ${c.diff.guitar}`,`diff_bass = ${c.diff.bass}`,
    `diff_drums = ${c.diff.drums}`,'diff_keys = -1','diff_rhythm = -1','pro_drums = True','five_lane_drums = False','delay = 0',
    'loading_phrase = Chart generado automaticamente con Clone Sound',''].join('\r\n');
}
const api={RES,DIFFS,CH_AUDIO,bsearch,makeTempoMap,generateChart,chartText,iniText,audioName};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CloneChart=api;
})(typeof self!=='undefined'?self:this);
