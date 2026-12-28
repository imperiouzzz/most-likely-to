/* Most Likely To: sound effects, raccoon voices and music, made in code with the Web Audio API.
   The one audio file is the Whistle track (music/whistle.mp3, made for the game), downloaded only when it's about to play.
   window.MLTSound.unlock()        call inside a tap/click once (browsers only allow sound after one)
   window.MLTSound.play(name)      play an effect; returns its length in seconds
   window.MLTSound.music(style)    'whistle', 'amapiano', 'gameshow' or null to stop (fades in and out)
   window.MLTSound.mute(true|false), .volume('music'|'sfx', 0..1)
   window.MLTSound.render(seconds, fn)  render offline to an AudioBuffer (for checks and downloads) */
(function(){
'use strict';
const AC=window.AudioContext||window.webkitAudioContext;
const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
const N=n=>440*Math.pow(2,(n-69)/12); // MIDI note number to Hz
const R=(a,b)=>a+Math.random()*(b-a);

function Synth(ctx){
  // ---- signal chain: instruments → buses → master → limiter-ish compressor → speakers
  const comp=ctx.createDynamicsCompressor();
  comp.threshold.value=-12;comp.knee.value=8;comp.ratio.value=6;comp.attack.value=.002;comp.release.value=.15;
  comp.connect(ctx.destination);
  const master=ctx.createGain();master.gain.value=.9;master.connect(comp);
  const sfx=ctx.createGain();sfx.gain.value=.85;sfx.connect(master);
  const musVol=ctx.createGain();musVol.gain.value=.3;musVol.connect(master);
  const musDuck=ctx.createGain();musDuck.connect(musVol);
  const musFade=ctx.createGain();musFade.gain.value=0;musFade.connect(musDuck);
  const musIn=ctx.createGain();musIn.connect(musFade);

  // small room reverb from a generated impulse
  const verb=ctx.createConvolver();
  {const len=Math.floor(ctx.sampleRate*1.6),ir=ctx.createBuffer(2,len,ctx.sampleRate);
   for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3.2)}
   verb.buffer=ir}
  const verbIn=ctx.createGain();verbIn.connect(verb);
  const verbOut=ctx.createGain();verbOut.gain.value=.28;verb.connect(verbOut);verbOut.connect(master);

  // two seconds of white noise, shared by every noisy sound
  const nb=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  {const d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}

  // log drum: a pitched thump pushed through soft distortion, then rounded off
  const logIn=ctx.createGain();
  const drive=ctx.createWaveShaper();
  {const c=new Float32Array(1024);for(let i=0;i<1024;i++){const x=i/511.5-1;c[i]=Math.tanh(2.6*x)}drive.curve=c}
  const logLP=ctx.createBiquadFilter();logLP.type='lowpass';logLP.frequency.value=1300;
  logIn.connect(drive);drive.connect(logLP);logLP.connect(musIn);

  // ---- building blocks
  function send(node,wet){if(wet){const s=ctx.createGain();s.gain.value=wet;node.connect(s);s.connect(verbIn)}}
  // gain with a quick attack and an exponential fade
  function amp(dest,t,peak,a,d,wet){
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(peak,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);
    g.connect(dest);send(g,wet);return g}
  // gain that holds, then releases
  function amp2(dest,t,peak,a,hold,r,wet){
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(peak,t+a);g.gain.setValueAtTime(peak,t+a+hold);g.gain.exponentialRampToValueAtTime(.0001,t+a+hold+r);
    g.connect(dest);send(g,wet);return g}
  function tone(type,f,t,dur,dest){const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);o.connect(dest);o.start(t);o.stop(t+dur+.05);return o}
  function noise(t,dur,dest){const s=ctx.createBufferSource();s.buffer=nb;s.loop=true;s.connect(dest);s.start(t,Math.random()*1.5);s.stop(t+dur+.05);return s}
  function filt(type,f,q,dest){const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;if(q!=null)b.Q.value=q;b.connect(dest);return b}
  function lfo(t,dur,rate,depth,param,delay){const l=ctx.createOscillator();l.frequency.value=rate;const g=ctx.createGain();
    if(delay){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(depth,t+delay)}else g.gain.value=depth;
    l.connect(g);g.connect(param);l.start(t);l.stop(t+dur+.05)}
  // parallel band-pass filters that shape a buzzy source into a vowel
  function vowel(dest,fs){const inp=ctx.createGain();fs.forEach(([f,q,a])=>{const g=ctx.createGain();g.gain.value=a;g.connect(dest);const b=filt('bandpass',f,q,g);inp.connect(b)});return inp}

  // ---- instruments
  function kick(t,dest,v){const g=amp(dest,t,v,.002,.32);const o=tone('sine',150,t,.4,g);o.frequency.exponentialRampToValueAtTime(42,t+.13);
    const c=amp(dest,t,v*.25,.001,.012);noise(t,.02,filt('highpass',2500,null,c))}
  function clap(t,dest,v){for(let i=0;i<3;i++){const tt=t+i*.011,last=i===2;const g=amp(dest,tt,v*(last?1:.6),.001,last?.16:.012,.25);noise(tt,.2,filt('bandpass',1500,1.1,g))}}
  function hat(t,dest,v,open){const g=amp(dest,t,v,.001,open?.22:.035);noise(t,.3,filt('highpass',7500,null,g))}
  function shaker(t,dest,v){const g=amp(dest,t,v,.012,.045);noise(t,.1,filt('bandpass',6500,1.4,g))}
  function snare(t,dest,v){const g=amp(dest,t,v,.001,.16,.2);noise(t,.2,filt('bandpass',3000,.7,g));
    const b=amp(dest,t,v*.6,.001,.08);const o=tone('triangle',220,t,.1,b);o.frequency.exponentialRampToValueAtTime(160,t+.08)}
  function wood(t,dest,v,f){const g=amp(dest,t,v,.001,.05,.15);tone('sine',f,t,.08,g);const g2=amp(dest,t,v*.5,.001,.02);noise(t,.03,filt('bandpass',f*2,4,g2))}
  function logdrum(t,f,v,dur){const g=amp(logIn,t,v,.003,dur);const o=tone('sine',f*1.9,t,dur+.1,g);o.frequency.exponentialRampToValueAtTime(f,t+.035);
    const s=amp(musIn,t,v*.45,.004,dur*.9);const o2=tone('sine',f*1.9,t,dur+.1,s);o2.frequency.exponentialRampToValueAtTime(f,t+.035)}
  // electric piano (FM): warm body with a bell-like tine on top
  function ep(t,f,v,dur,dest){const g=amp(dest,t,v,.004,dur,.35);
    const c=ctx.createOscillator();c.frequency.value=f;const m=ctx.createOscillator();m.frequency.value=f;
    const mg=ctx.createGain();mg.gain.setValueAtTime(f*2.2,t);mg.gain.exponentialRampToValueAtTime(f*.15,t+Math.min(dur,.9));
    m.connect(mg);mg.connect(c.frequency);c.connect(g);c.start(t);m.start(t);c.stop(t+dur+.05);m.stop(t+dur+.05);
    const tg=amp(dest,t,v*.18,.001,.12);tone('sine',f*4,t,.15,tg)}
  // brass: two detuned saws through an opening filter, with optional vibrato
  function brass(t,f,v,dur,dest,vib){const g=amp2(dest,t,v,.025,dur,.18,.25);const lp=filt('lowpass',500,2,g);
    lp.frequency.setValueAtTime(500,t);lp.frequency.exponentialRampToValueAtTime(3800,t+.05);lp.frequency.exponentialRampToValueAtTime(1700,t+.35);
    [-7,7].forEach(cents=>{const o=tone('sawtooth',f,t,dur+.25,lp);o.detune.value=cents;if(vib)lfo(t,dur+.25,5.5,f*.012,o.frequency,Math.max(.3,dur*.5))})}
  function bass(t,f,v,dur){const g=amp2(musIn,t,v,.005,dur,.06);const lp=filt('lowpass',350,4,g);
    lp.frequency.setValueAtTime(1600,t);lp.frequency.exponentialRampToValueAtTime(350,t+.12);tone('sawtooth',f,t,dur+.1,lp);
    const s=amp2(musIn,t,v*.7,.005,dur,.06);tone('sine',f,t,dur+.1,s)}
  function pluck(t,f,v,dur,dest){const g=amp(dest,t,v,.004,dur,.3);const lp=filt('lowpass',f*6,1,g);
    lp.frequency.setValueAtTime(f*8,t);lp.frequency.exponentialRampToValueAtTime(f*2,t+dur);tone('square',f,t,dur+.05,lp);
    const g2=amp(dest,t,v*.4,.004,dur*1.3,.3);tone('triangle',f*2,t,dur*1.3+.05,g2)}
  function bell(t,f,v,dest,dec){dec=dec||1.2;[[1,1,dec],[2,.45,dec*.6],[2.76,.3,dec*.4],[5.4,.12,dec*.25]].forEach(([r,a,d])=>{const g=amp(dest,t,v*a,.002,d,.4);tone('sine',f*r,t,d+.05,g)})}

  // ---- sound effects (each takes a start time and returns its length in seconds)
  const fx={
    // any button: a short soft click
    tap(t){const g=amp(sfx,t,.2,.002,.035);const o=tone('sine',1250,t,.05,g);o.frequency.exponentialRampToValueAtTime(820,t+.03);
      const c=amp(sfx,t,.05,.001,.008);noise(t,.015,filt('highpass',4000,null,c));return .05},
    // tapping a player to pick them: a rising bloop
    pick(t){const f=R(470,540);const g=amp(sfx,t,.34,.004,.13,.12);const o=tone('triangle',f,t,.16,g);o.frequency.exponentialRampToValueAtTime(f*1.8,t+.07);
      const g2=amp(sfx,t+.04,.12,.003,.09,.15);tone('sine',f*3,t+.04,.12,g2);return .17},
    // a vote lands: a soft bubbly pop, a little different each time
    tick(t){const f=R(620,780);const g=amp(sfx,t,.55,.003,.09,.1);const o=tone('sine',f,t,.12,g);o.frequency.exponentialRampToValueAtTime(f*1.9,t+.05);
      const c=amp(sfx,t,.1,.001,.01);noise(t,.02,filt('highpass',3000,null,c));return .12},
    // someone joins the waiting room
    join(t){[[N(76),0],[N(83),.07]].forEach(([f,d])=>{const g=amp(sfx,t+d,.32,.004,.12,.2);tone('triangle',f,t+d,.16,g)});return .25},
    // the next question slides in
    whoosh(t){const d=.5;const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.45,t+d*.6);g.gain.exponentialRampToValueAtTime(.0001,t+d);g.connect(sfx);
      const bp=filt('bandpass',500,1.5,g);bp.frequency.setValueAtTime(400,t);bp.frequency.exponentialRampToValueAtTime(3500,t+d*.65);bp.frequency.exponentialRampToValueAtTime(1200,t+d);noise(t,d,bp);return d},
    // snare roll that builds; o.dur sets its length
    drumroll(t,o){const dur=(o&&o.dur)||2.2;let x=0;while(x<dur){const k=x/dur,v=.12+.5*k*k,tt=t+x;
      const g=amp(sfx,tt,v,.001,.07,.15);noise(tt,.09,filt('bandpass',R(2300,2900),.8,g));const b=amp(sfx,tt,v*.35,.001,.03);tone('triangle',190,tt,.05,b);x+=R(.036,.046)}return dur},
    // the reveal: "ta-DAA!" brass with a cymbal
    tada(t){[N(67),N(71),N(74)].forEach(f=>brass(t,f,.13,.09,sfx));const t2=t+.17;[N(72),N(76),N(79),N(84)].forEach(f=>brass(t2,f,.11,.9,sfx,true));
      const cg=amp(sfx,t2,.2,.002,1.6,.3);noise(t2,1.7,filt('highpass',5500,null,cg));
      const kg=amp(sfx,t2,.6,.002,.3);const o=tone('sine',130,t2,.35,kg);o.frequency.exponentialRampToValueAtTime(48,t2+.15);return 1.6},
    // confetti: a party popper and sparkles
    pop(t){const g=amp(sfx,t,.7,.001,.06,.2);noise(t,.08,filt('bandpass',1100,1,g));const kg=amp(sfx,t,.5,.001,.12);const o=tone('sine',320,t,.15,kg);o.frequency.exponentialRampToValueAtTime(70,t+.1);
      for(let i=0;i<9;i++){const tt=t+.08+Math.random()*.6;const sg=amp(sfx,tt,R(.05,.11),.001,R(.08,.2),.6);tone('sine',R(2200,4200),tt,.25,sg)}return .8},
    // guess was right: ding-ding
    right(t){bell(t,N(84),.32,sfx,1);bell(t+.11,N(91),.32,sfx,1.4);return 1.5},
    // guess was wrong: game-show buzzer
    wrong(t){[[0,.16,150],[.22,.42,118]].forEach(([d,len,f])=>{const g=amp2(sfx,t+d,.12,.005,len,.04);const lp=filt('lowpass',1600,1,g);tone('square',f,t+d,len+.1,lp);tone('square',f*1.04,t+d,len+.1,lp)});return .7},
    // a shoutout: a little crowd going "awww"
    aww(t){const out=ctx.createGain();out.gain.value=.9;out.connect(sfx);send(out,.35);
      const vin=vowel(out,[[650,5,1],[1050,7,.7],[2600,9,.25]]);
      for(let i=0;i<6;i++){const st=t+R(0,.08),p=R(170,330);const g=ctx.createGain();g.gain.setValueAtTime(.0001,st);g.gain.linearRampToValueAtTime(.16,st+.15);g.gain.setValueAtTime(.16,st+.55);g.gain.exponentialRampToValueAtTime(.0001,st+1.0);g.connect(vin);
        const o=tone('sawtooth',p*1.1,st,1.05,g);o.frequency.linearRampToValueAtTime(p,st+.2);o.frequency.linearRampToValueAtTime(p*.78,st+1.0);lfo(st,1.05,R(4.5,6),p*.015,o.frequency)}
      return 1.1},
    // Say hi: a bright little chime
    chime(t){[N(79),N(84),N(88),N(91)].forEach((f,i)=>bell(t+i*.075,f,.18,sfx,.7));return 1},

    // ---- the raccoons
    // Miss Kisser: a sweet giggle
    pink(t){[1000,940,900,840,780].forEach((f,i)=>{const st=t+i*.085;const g=amp(sfx,st,.32-i*.04,.008,.06,.25);const o=tone('triangle',f*.92,st,.09,g);
      o.frequency.linearRampToValueAtTime(f*1.08,st+.025);o.frequency.linearRampToValueAtTime(f*.95,st+.07);
      const n=amp(sfx,st,.035,.005,.04);noise(st,.06,filt('bandpass',4500,2,n))});return .5},
    // Her-Frank: a grumpy "hmph"
    blue(t){const g=amp(sfx,t,.5,.01,.28);const lp=filt('lowpass',900,1,g);lp.frequency.setValueAtTime(1400,t);lp.frequency.exponentialRampToValueAtTime(350,t+.28);noise(t,.32,lp);
      const v=amp2(sfx,t,.22,.02,.12,.12);const l2=filt('lowpass',600,3,v);const o=tone('sawtooth',105,t,.3,l2);o.frequency.exponentialRampToValueAtTime(72,t+.25);return .4},
    // Maus Maus: a cocky "heh-heh"
    orange(t){[0,.16].forEach((d,i)=>{const st=t+d;const h=amp(sfx,st,.1,.005,.03);noise(st,.04,filt('bandpass',1600,1.5,h));
      const vt=st+.022,p=200*(1+i*.06);const vin=vowel(sfx,[[550,6,1],[1800,10,.6],[2600,10,.2]]);
      const g=ctx.createGain();g.gain.setValueAtTime(.0001,vt);g.gain.linearRampToValueAtTime(1.7,vt+.015);g.gain.exponentialRampToValueAtTime(.0001,vt+.11);g.connect(vin);
      const o=tone('sawtooth',p,vt,.12,g);o.frequency.exponentialRampToValueAtTime(p*1.15,vt+.09)});return .35},
    // Veri Berri: a nerdy "eep?" squeak
    purple(t){[[0,1150,2100,.11],[.16,1450,2700,.13]].forEach(([d,a,b,len])=>{const st=t+d;const g=amp(sfx,st,.22,.006,len,.15);
      const o=tone('sine',a,st,len+.05,g);o.frequency.exponentialRampToValueAtTime(b,st+len*.8);lfo(st,len,28,a*.04,o.frequency)});return .35}
  };

  // ---- music: two 8-bar loops on a 16th-note grid
  // Amapiano in F minor, 112 BPM: log drums, shakers, jazzy offbeat e-piano chords
  const AMA=[{r:41,v:[56,60,63,67]},{r:46,v:[56,60,61,65]},{r:39,v:[55,58,62,65]},{r:37,v:[53,56,60,63]}];
  const LOG=[{0:[1,3],3:[1,2],6:[2,2],8:[1.5,2],11:[1,2],14:[2,2]},{0:[1,3],3:[1,3],7:[1.5,2],10:[2,2],12:[1,1],13:[1,3]}];
  // Game show in C major, 126 BPM: four on the floor, octave bass, brass stabs, a plucky hook
  const GS=[{r:48,v:[64,67,72]},{r:45,v:[64,69,72]},{r:41,v:[65,69,72]},{r:43,v:[62,67,71]}];
  const MEL=[{0:79,2:76,4:79,6:84,10:83,12:81,14:79},{0:81,2:76,4:81,6:84,10:83,12:81,14:76},{0:77,2:81,4:84,6:86,10:84,12:81,14:77},{0:79,2:83,4:86,6:83,8:81,10:83,12:84,14:86}];
  const STYLES={
    amapiano:{bpm:112,step(i,t,sd){const s=i%16,bar=Math.floor(i/16)%8,ch=AMA[bar%4],ts=t+(s%2?sd*.14:0); // a little swing on the off 16ths
      if(s%4===0)kick(t,musIn,s%8===0?.8:.42);
      if(s===4||s===12)clap(t,musIn,.3);
      shaker(ts,musIn,s%4===2?.2:.08);
      if(s===6||s===14)hat(t,musIn,.07,true);
      if(s===3||s===7||s===10||s===13)wood(ts,musIn,.13,s===10?1400:1750);
      const L=LOG[bar%2][s];if(L)logdrum(ts,N(ch.r)*L[0],.5,L[1]*sd*1.1);
      const P=bar%2?[2,6,10,13]:[3,6,11,14];if(P.includes(s))ch.v.forEach(n=>ep(ts,N(n),.065,(s>=13?3:2.2)*sd,musIn));
      if(bar>=4&&(s===0||s===8))bell(t,N(ch.v[3]+12),.035,musIn,.9)}},
    gameshow:{bpm:126,step(i,t,sd){const s=i%16,bar=Math.floor(i/16)%8,ch=GS[bar%4];
      if(s%4===0)kick(t,musIn,.75);
      if(s===4||s===12)snare(t,musIn,.34);
      if(s%2)hat(t,musIn,.035);else if(s%4)hat(t,musIn,.12);
      if(s%2===0)bass(t,N(ch.r+(s%4===2?12:0)-12),.22,sd*1.4);
      if(s===0||s===10||(s===6&&bar%2))ch.v.forEach(n=>brass(t,N(n),.04,sd*1.1,musIn));
      if(bar<4){const m=MEL[bar][s];if(m)pluck(t,N(m),.1,(s===6?4:1.8)*sd,musIn)}
      else if(s%2===0)pluck(t,N(ch.v[(s/2)%3]+12),.035,sd*1.2,musIn)}}
  };

  // the Whistle track: its opening plays the first time, then 8 bars at 113 BPM go round
  const LOOP_AT=14.318,LOOP_LEN=8*4*60/113;
  const TRK=1.8; // as loud as the music made in code
  const trkVol=ctx.createGain();trkVol.gain.value=TRK;trkVol.connect(musFade);
  let trk=null,src=null,opened=false;
  // blend the end of the loop into the moment before its start, so the join can't be heard
  function setTrack(b){const sr=b.sampleRate,a=Math.round(LOOP_AT*sr),e=Math.round((LOOP_AT+LOOP_LEN)*sr),w=Math.round(.03*sr);
    for(let c=0;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<w;i++){const k=i/w;d[e-w+i]=d[e-w+i]*(1-k)+d[a-w+i]*k}}
    trk=b}

  let style=null,step=0,next=0,timer=0;
  function pump(){const st=STYLES[style];if(!st)return;const sd=60/st.bpm/4,ahead=typeof document!=='undefined'&&document.hidden?1.5:.15;
    while(next<ctx.currentTime+ahead){st.step(step,next,sd);step++;next+=sd}}
  function music(s){
    s=STYLES[s]||(s==='whistle'&&trk)?s:null;if(s===style)return;
    const now=ctx.currentTime,g=musFade.gain;
    if(timer){clearInterval(timer);timer=0}
    if(src){src.stop(now+.45);src=null}
    g.cancelScheduledValues(now);g.setValueAtTime(g.value,now);g.linearRampToValueAtTime(0,now+.4);
    style=s;if(!s)return;
    g.setValueAtTime(0,now+.45);
    if(s==='whistle'){
      src=ctx.createBufferSource();src.buffer=trk;src.loop=true;src.loopStart=LOOP_AT;src.loopEnd=LOOP_AT+LOOP_LEN;src.connect(trkVol);
      // the first time it starts with its opening, turned down a little because it's recorded louder than the rest;
      // after that (back from another app, say) the loop fades in
      const v=trkVol.gain,at=now+.45;v.cancelScheduledValues(now);v.setValueAtTime(opened?TRK:TRK*.6,now);
      if(!opened){v.setValueAtTime(TRK*.6,at+2.3);v.linearRampToValueAtTime(TRK,at+2.8)}
      g.linearRampToValueAtTime(1,now+(opened?2:.5));src.start(now+.45,opened?LOOP_AT:0);opened=true;return}
    step=0;next=now+.45;g.linearRampToValueAtTime(1,now+2);
    pump();timer=setInterval(pump,25);
  }
  // render a stretch of music straight away (offline checks): no timer, no fades
  function scheduleMusic(s,t0,steps){const st=STYLES[s];const sd=60/st.bpm/4;musFade.gain.setValueAtTime(1,0);for(let i=0;i<steps;i++)st.step(i,t0+i*sd,sd);return steps*sd}
  // dip the music under a big moment
  function duck(t,len){const g=musDuck.gain;g.cancelScheduledValues(t);g.setTargetAtTime(.3,t,.04);g.setTargetAtTime(1,t+len,.35)}

  return {ctx,fx,music,setTrack,get hasTrack(){return !!trk},scheduleMusic,duck,master,sfx,musVol,styles:Object.keys(STYLES),get style(){return style}};
}

// ---- the page-wide player
let ctx=null,syn=null,muted=false,want=null,resuming=null;
const vols={music:.3,sfx:.85};
// the Whistle track downloads the first time it's wanted. If it takes more than a moment (or fails), Amapiano plays until it's here
const TRACK='music/whistle.mp3?v=1';
let track=null,standIn=false;
function getTrack(){
  if(track)return;
  const wait=setTimeout(()=>{standIn=true;tune()},1500);
  track=fetch(TRACK,{cache:'force-cache'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer()})
    .then(a=>new Promise((res,rej)=>{const p=ctx.decodeAudioData(a,res,rej);if(p&&p.catch)p.catch(rej)}))
    .then(b=>{syn.setTrack(b)})
    .catch(()=>{standIn=true;setTimeout(()=>{track=null;tune()},30000)}) // try again in a while
    .then(()=>{clearTimeout(wait);tune()});
}
// play what's wanted, as soon as the browser lets the page make sound
function tune(){
  if(!syn||ctx.state!=='running')return;
  let s=want;
  if(s==='whistle'&&!syn.hasTrack){getTrack();s=standIn?'amapiano':null}
  if(syn.style!==s)syn.music(s);
}
const DUCK={drumroll:1,tada:1,right:1,wrong:1,aww:1};
const API={
  supported:!!AC,
  // call from inside a tap or click: browsers only let a page make sound after one. Until it runs, every call tries again
  // (an iPhone can refuse the first try, and pauses the sound after a phone call or a trip to another app).
  // start() makes the same try with no tap, on load: a few browsers allow it (desktop Chrome, on sites people visit often).
  unlock(){
    if(!AC)return false;
    if(!ctx){try{ctx=new AC({latencyHint:'interactive'})}catch(e){ctx=new AC()}syn=Synth(ctx);
      syn.musVol.gain.value=vols.music;syn.sfx.gain.value=vols.sfx;syn.master.gain.value=muted?0:.9;
      ctx.onstatechange=()=>{if(want)tune();dispatchEvent(new Event('mltsound'))}}
    if(ctx.state!=='running'){
      // older iPhones only wake up after something actually plays inside the tap
      try{const b=ctx.createBuffer(1,1,22050),s=ctx.createBufferSource();s.buffer=b;s.connect(ctx.destination);s.start(0)}catch(e){}
      const p=ctx.resume().then(()=>{if(resuming===p)resuming=null;if(want)tune()}).catch(()=>{if(resuming===p)resuming=null});
      resuming=p;
    }
    else if(want)tune();
    return true},
  start(){return API.unlock()},
  get ready(){return !!ctx&&ctx.state==='running'},
  get muted(){return muted},
  effects:['tap','pick','tick','join','whoosh','drumroll','tada','pop','right','wrong','aww','chime','pink','blue','orange','purple'],
  styles:['amapiano','gameshow'], // the ones made in code; 'whistle' is the track
  play(name,o){
    if(muted||!syn||!syn.fx[name])return 0;
    // tapped while the browser is still waking the sound up: play it as soon as it can
    if(ctx.state!=='running'){if(resuming&&o&&o.now)resuming.then(()=>API.play(name,{...o,now:false}));return 0}
    o=o||{};const t=ctx.currentTime+.02+(o.delay||0);
    const len=syn.fx[name](t,o);if(DUCK[name])syn.duck(t,len);return len},
  music(style){want=style||null;tune()},
  get musicStyle(){return want},
  get playing(){return syn?syn.style:null}, // what is heard right now: Amapiano can be standing in for Whistle
  mute(b){muted=!!b;if(syn){const g=syn.master.gain,now=ctx.currentTime;g.cancelScheduledValues(now);g.setValueAtTime(g.value,now);g.linearRampToValueAtTime(muted?0:.9,now+.15)}},
  volume(bus,v){vols[bus]=Math.max(0,Math.min(1,v));if(syn)(bus==='music'?syn.musVol:syn.sfx).gain.value=vols[bus]},
  // offline render: fn(synth, ctx) schedules sounds; resolves to an AudioBuffer
  render(seconds,fn,rate){rate=rate||44100;const oc=new OAC(2,Math.ceil(rate*seconds),rate);const s=Synth(oc);fn(s,oc);return oc.startRendering()},
  // AudioBuffer → 16-bit WAV Blob
  wav(buf){const ch=buf.numberOfChannels,len=buf.length,rate=buf.sampleRate,dv=new DataView(new ArrayBuffer(44+len*ch*2));
    const w=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i))};
    w(0,'RIFF');dv.setUint32(4,36+len*ch*2,true);w(8,'WAVEfmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,ch,true);
    dv.setUint32(24,rate,true);dv.setUint32(28,rate*ch*2,true);dv.setUint16(32,ch*2,true);dv.setUint16(34,16,true);w(36,'data');dv.setUint32(40,len*ch*2,true);
    const data=[];for(let c=0;c<ch;c++)data.push(buf.getChannelData(c));let o=44;
    for(let i=0;i<len;i++)for(let c=0;c<ch;c++){const v=Math.max(-1,Math.min(1,data[c][i]));dv.setInt16(o,v<0?v*32768:v*32767,true);o+=2}
    return new Blob([dv],{type:'audio/wav'})}
};
window.MLTSound=API;
})();
