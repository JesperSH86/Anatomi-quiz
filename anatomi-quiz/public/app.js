(() => {
  'use strict';
  const root = document.querySelector('#root');
  const statusPill = document.querySelector('#status-pill');
  const view = location.pathname.startsWith('/teacher') ? 'teacher' : location.pathname.startsWith('/play') ? 'play' : 'home';
  let busy = false, networkIssue = false, latest = null, signature = '', currentCode = '', hostToken = '', teamToken = '';
  let draftAnswer = '', draftWager = 2;
  const hostKey = 'anatomi_host_v1';
  const savedHost = safeJson(localStorage.getItem(hostKey));
  if (view === 'teacher' && savedHost) { currentCode = savedHost.code || ''; hostToken = savedHost.token || ''; }
  if (view === 'play') { currentCode = new URLSearchParams(location.search).get('code')?.trim().toUpperCase() || ''; restoreTeam(); }

  function safeJson(s) { try{return JSON.parse(s || 'null');} catch{return null;} }
  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function attr(s){return escapeHtml(s);}
  function getTeamKey() { return 'anatomi_team_' + currentCode; }
  function restoreTeam() { const saved = safeJson(localStorage.getItem(getTeamKey())); teamToken = saved?.token || ''; }
  function safeImage(s) { return typeof s === 'string' && /^\/images\/slide-\d+\.jpg$/.test(s) ? s : ''; }
  function joinUrl() { return `${location.origin}/play?code=${encodeURIComponent(currentCode)}`; }
  function number(n) { return (n > 0 ? '+' : '') + n; }
  function currentRoute() { return view; }
  async function request(url, opts = {}) {
    const headers={'Content-Type':'application/json'};
    if (view==='teacher' && hostToken) headers['x-host-token']=hostToken;
    if (view==='play' && teamToken) headers['x-team-token']=teamToken;
    const response=await fetch(url,{headers,...opts,headers:{...headers,...(opts.headers||{})},cache:'no-store'});
    let data;
    try { data=await response.json(); } catch { data={error:'Serveren svarede ikke som forventet.'}; }
    if (!response.ok) throw Error(data.error||`Serverfejl (${response.status})`);
    return data;
  }
  function errorMessage(msg) {
    const slot=document.querySelector('#message');
    if (slot) { slot.textContent=msg;slot.hidden=false;slot.scrollIntoView({block:'nearest'}); }
    else alert(msg);
  }
  function setStatus(s) { if(statusPill) statusPill.textContent=s; }
  function sectionHeader(title, subtitle, right='') { return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div>${right}</div>`; }
  function button(label, type='primary', extra='') {return `<button class="button ${type}" ${extra}>${label}</button>`;}
  function lobbyTag(state) { return `<span class="chip good">● ${state.count} af ${state.maxTeams} hold tilsluttet</span>`; }
  function question(state) {
    if (!state.question) return '';
    const q=state.question, image=safeImage(q.image);
    return `<article class="question-card"><div class="question-num">SPØRGSMÅL ${q.number} / ${q.total}</div><h2>${escapeHtml(q.text)}</h2>${image?`<img class="question-image" src="${image}" alt="Illustration til spørgsmål ${q.number}">`:''}</article>`;
  }
  function scoreboard(teams) {
    const sorted=[...teams].sort((a,b)=>(b.score??0)-(a.score??0) || a.name.localeCompare(b.name,'da'));
    return `<div class="score-list">${sorted.map((t,i)=>`<div class="score-row"><span class="position">${i===0?'★':i+1+'.'}</span><span class="name">${escapeHtml(t.name)}</span><span class="points">${number(t.score??0)} p.</span></div>`).join('')}</div>`;
  }
  function countdown(state) {
    if (state.phase!=='question') return '';
    return `<div class="card-row"><div><div class="q-label">TID TILBAGE</div><div class="countdown" id="timer" data-deadline="${Number(state.deadline)||0}">--:--</div></div><div class="chip amber">Svar åbne</div></div>`;
  }
  function countOfAnswers(state) {return state.teams.filter(x=>x.answer||x.submitted).length;}
  function renderHome() {
    root.innerHTML=`<section class="hero"><div class="eyebrow">HOLDQUIZ · LIVE I TEAMS</div><h1>Kan dit hold<br><span class="brand-accent">kroppens anatomi?</span></h1><p>12 spørgsmål om muskler, led og skader. Diskutér med dit hold, send ét fælles svar og sats 1–4 point. Jo mere sikre I er, jo mere er der på spil.</p><div class="hero-actions"><a class="button primary" href="/play">Jeg er elev →</a><a class="button secondary" href="/teacher">Jeg er lærer →</a></div><div class="howto"><span>12 åbne spørgsmål</span><span>2–12 hold</span><span>1–4 point pr. svar</span></div></section>`;
  }
  function renderCreateHost() {
    setStatus('QUIZMASTER');
    root.innerHTML=`<section style="max-width:670px;margin:auto">${sectionHeader('Start en ny quiz','Opret et spil, del koden med eleverne og styr alle 12 spørgsmål fra denne skærm.')}
      <div class="panel"><form class="form" id="create-form"><label class="field">Maksimalt antal hold<select id="team-count" class="select">${Array.from({length:11},(_,i)=>i+2).map(n=>`<option value="${n}" ${n===6?'selected':''}>${n} hold</option>`).join('')}</select></label>
      <label class="field">Svartid pr. spørgsmål<select class="select" id="time-limit"><option value="60">60 sekunder</option><option value="90" selected>90 sekunder</option><option value="120">120 sekunder</option><option value="180">180 sekunder</option><option value="300">5 minutter</option></select></label>
      <p class="note">Ingen elevkonti er nødvendige. Alle deltagere bruger én fælles spilkode, og én holdkaptajn afleverer svaret. Holdene diskuterer i Teams-grupperum.</p>
      <div id="message" class="error" hidden></div>${button('Opret quiz og få spilkode','primary','type="submit"')}</form></div></section>`;
    document.querySelector('#create-form').addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;busy=true;
      try {
        const data=await request('/api/game',{method:'POST',body:JSON.stringify({maxTeams:Number(document.querySelector('#team-count').value),seconds:Number(document.querySelector('#time-limit').value)})});
        currentCode=data.code;hostToken=data.hostToken;
        localStorage.setItem(hostKey,JSON.stringify({code:currentCode,token:hostToken}));
        await refresh(true);
      } catch(err){errorMessage(err.message)} finally{busy=false;}
    });
  }
  function renderLobbyHost(state) {
    setStatus('QUIZMASTER · VENTER');
    root.innerHTML=`${sectionHeader('Spillet er klar','Del spilkoden med holdkaptajnerne, og lad dem tilslutte deres hold.',lobbyTag(state))}
      <div class="grid"><section class="panel stack"><div class="q-label">SPILKODE</div><div class="code">${escapeHtml(state.code)}</div><div class="info-line">Eleverne går til <strong>${escapeHtml(location.host)}/play</strong> og indtaster koden.</div>
      <div class="pill-row">${button('Kopiér elevlink','secondary','data-action="copy-link"')}${button('Kopiér kode','ghost','data-action="copy-code"')}</div><div class="separator"></div><p class="note">Eleverne bliver i Teams-grupperummene under quizzen. De kan bruge linket på computer eller mobil. Udpeg én holdkaptajn på hvert hold.</p></section>
      <section class="panel stack"><div class="card-row"><h3>Tilmeldte hold</h3>${lobbyTag(state)}</div>
      ${state.teams.length?`<div class="roster">${state.teams.map(t=>`<div class="team-bubble">● ${escapeHtml(t.name)}</div>`).join('')}</div>`:'<div class="waiting"><div class="icon">⌛</div><div class="muted">Venter på første hold …</div></div>'}
      <div class="spacer"></div>${button('Start spørgsmål 1 →','primary',`data-action="start" ${state.teams.length?'':'disabled'}`)}</section></div>
      <div class="top-actions">${button('Opret et nyt spil','ghost','data-action="reset-host"')}</div><div id="message" class="error" hidden></div>`;
  }
  function teacherProgress(state){return `<div class="progress"><div style="width:${100*state.question.number/state.question.total}%"></div></div>`;}
  function renderQuestionHost(state) {
    const answers=countOfAnswers(state);
    setStatus(`QUIZMASTER · ${state.question.number}/12`);
    root.innerHTML=`${sectionHeader('Spørgsmål '+state.question.number,`${answers} af ${state.teams.length} hold har afleveret.`, `<span class="chip">${state.question.number} / ${state.questionCount}</span>`)}
      <div class="grid"><div class="stack">${question(state)}${teacherProgress(state)}</div><aside class="sidebar"><div class="panel stack">${countdown(state)}<div class="separator"></div><h3>Holdenes status</h3>
      <div class="compact-list">${state.teams.map(t=>`<div class="compact-item card-row"><strong>${escapeHtml(t.name)}</strong><span class="${t.answer?'success':'muted'}">${t.answer?'✓ Afleveret':'Venter'}</span></div>`).join('')}</div>
      ${button('Luk for svar og bedøm','primary','data-action="close"')}<p class="note">Svarene vises først, når du lukker for indlevering. Ved tidsudløb lukker spørgsmålet automatisk.</p></div></aside></div><div id="message" class="error" hidden></div>`;
  }
  function renderGradingHost(state) {
    const graded=state.teams.filter(t=>t.answer && t.grade!==null).length;
    const answered=state.teams.filter(t=>t.answer).length;
    setStatus(`BEDØMMELSE · ${state.question.number}/12`);
    root.innerHTML=`${sectionHeader(`Bedøm spørgsmål ${state.question.number}`,`${graded} af ${answered} afleverede svar er bedømt.`, `<span class="chip amber">Svar lukket</span>`)}
      <div class="grid"><div class="stack">${question(state)}<div class="guide"><strong>Forslag til facit:</strong> ${escapeHtml(state.answerGuide||'Læreren vurderer svarene fagligt.')}</div></div>
      <section class="panel stack"><h3>Holdenes besvarelser</h3>${state.teams.map(t=>`<article class="teacher-response"><div class="head"><strong>${escapeHtml(t.name)}</strong><span class="badge">${t.answer?`${t.answer.wager} point sats`:'0 point'}</span></div>
      ${t.answer?`<div class="answer">${escapeHtml(t.answer.text)}</div><div class="grade-actions">${button(`✓ Korrekt +${t.answer.wager}`,`small ${t.grade===t.answer.wager?'correct':'secondary'} ${t.grade===t.answer.wager?'active':''}`,`data-action="grade" data-team="${attr(t.id)}" data-correct="true"`)}${button(`✕ Forkert −${t.answer.wager}`,`small ${t.grade===-t.answer.wager?'incorrect':'secondary'} ${t.grade===-t.answer.wager?'active':''}`,`data-action="grade" data-team="${attr(t.id)}" data-correct="false"`)}</div>`:'<span class="muted">Intet svar (0 point)</span>'}</article>`).join('')}
      ${button('Vis pointstillingen →','primary',`data-action="reveal" ${graded===answered?'':'disabled'}`)}
      <p class="note">Du kan ændre en bedømmelse ved at trykke på den anden knap. Intet svar giver 0 point.</p></section></div><div id="message" class="error" hidden></div>`;
  }
  function renderReviewHost(state) {
    setStatus(`RESULTATER · ${state.question.number}/12`);
    root.innerHTML=`${sectionHeader('Pointstilling',`Spørgsmål ${state.question.number} er færdigt.`, `<span class="chip good">Resultater vist</span>`)}
      <div class="grid"><section class="panel stack"><h2>Stilling efter ${state.question.number} spørgsmål</h2>${scoreboard(state.teams)}</section><section class="panel stack"><h3>Næste skridt</h3><p class="note">Eleverne ser nu den samme pointstilling på deres egne skærme. Når du fortsætter, åbner næste spørgsmål automatisk hos alle hold.</p>
      ${button(state.question.number===state.questionCount?'Afslut quiz og vis vinder 🏆':'Åbn næste spørgsmål →','primary','data-action="next"')}
      <div class="separator"></div><h3>Sidste runde</h3><div class="compact-list">${state.teams.map(t=>`<div class="compact-item card-row"><span>${escapeHtml(t.name)}</span><strong>${number(t.grade??0)} p.</strong></div>`).join('')}</div></section></div><div id="message" class="error" hidden></div>`;
  }
  function renderFinishedHost(state) {
    setStatus('QUIZ AFSLUTTET');
    const best=[...state.teams].sort((a,b)=>b.score-a.score)[0]?.score ?? 0;
    const winners=state.teams.filter(t=>t.score===best).map(t=>t.name);
    root.innerHTML=`<section class="results stack"><div class="text-center"><div class="wordmark">🏆 FINALE</div><h1>${escapeHtml(winners.join(' & '))}</h1><p class="muted">${winners.length>1?'Delt førsteplads':'Vinder af Anatomi-quizzen'} · ${number(best)} point</p></div>
      <div class="panel stack"><h2>Endelig stilling</h2>${scoreboard(state.teams)}${button('Kopiér slutresultat','secondary','data-action="copy-results"')}</div>
      ${button('Opret ny quiz','primary','data-action="reset-host"')}</section><div id="message" class="error" hidden></div>`;
  }
  function renderHost(state) {
    if (state.phase==='lobby') renderLobbyHost(state);
    else if (state.phase==='question') renderQuestionHost(state);
    else if (state.phase==='grading') renderGradingHost(state);
    else if (state.phase==='review') renderReviewHost(state);
    else renderFinishedHost(state);
    root.insertAdjacentHTML('beforeend', `<div class="top-actions">${state.phase!=='lobby'&&state.phase!=='finished'?button('Opret nyt spil','secondary','data-action="reset-host"'):''} ${button('Genstart quiz','secondary','data-action="restart"')}</div>`);
  }
  function renderJoin() {
    setStatus('ELEV · TILSLUT');
    root.innerHTML=`<section class="join-box">${sectionHeader('Deltag i quizzen','Indtast koden fra din lærer. Udpeg én holdkaptajn, som afleverer for hele holdet.')}
      <form class="panel form" id="join-form"><label class="field">Spilkode<input required id="join-code" class="input" maxlength="6" autocomplete="off" spellcheck="false" placeholder="F.eks. AB23CD" value="${attr(currentCode)}"></label>
      <label class="field">Holdnavn<input required id="join-team" class="input" maxlength="32" autocomplete="off" placeholder="F.eks. Musklerne"></label>
      <div id="message" class="error" hidden></div>${button('Deltag som hold →','primary','type="submit"')}<p class="note">Kun én elev pr. hold skal sende svaret. Resten kan diskutere i Teams.</p></form></section>`;
    document.querySelector('#join-form').addEventListener('submit',async e=>{
      e.preventDefault();if (busy) return;busy=true;
      currentCode=document.querySelector('#join-code').value.trim().toUpperCase();
      const name=document.querySelector('#join-team').value.trim();
      try {
        const data=await request(`/api/game/${encodeURIComponent(currentCode)}/join`,{method:'POST',body:JSON.stringify({name})});
        teamToken=data.teamToken;
        localStorage.setItem(getTeamKey(),JSON.stringify({token:teamToken,name:data.name}));
        history.replaceState(null,'',`/play?code=${encodeURIComponent(currentCode)}`);
        await refresh(true);
      }catch(err){errorMessage(err.message);}finally{busy=false;}
    });
  }
  function renderPlayerLobby(state) {
    setStatus(`ELEV · HOLD ${state.ownTeam.name}`);
    root.innerHTML=`${sectionHeader('I er med!','Vent på, at læreren starter quizzen.',lobbyTag(state))}
      <div class="grid"><div class="panel waiting"><div class="icon">✓</div><div class="q-label">DIT HOLD</div><h2>${escapeHtml(state.ownTeam.name)}</h2><p class="muted">Spilkode: <strong>${escapeHtml(state.code)}</strong></p><p class="note">Diskutér spørgsmålene i Teams-grupperummet. Én holdkaptajn sender jeres fælles svar.</p></div>
      <div class="panel stack"><h3>Spillets regler</h3><p class="note">I får 12 spørgsmål. Ved hvert spørgsmål afleverer I ét svar og vælger 1, 2, 3 eller 4 point. Korrekt svar giver pluspoint; forkert svar giver minuspoint. Intet svar giver 0 point.</p><h3>Deltagende hold</h3><div class="roster">${state.teams.map(t=>`<span class="team-bubble">${escapeHtml(t.name)}</span>`).join('')}</div></div></div>`;
  }
  function renderPlayerQuestion(state) {
    const own=state.ownTeam;
    setStatus(`ELEV · ${state.question.number}/12`);
    root.innerHTML=`<div class="card-row" style="margin-bottom:20px"><div><div class="q-label">${escapeHtml(own.name)}</div><h1>Spørgsmål ${state.question.number}</h1></div><div class="chip amber">${state.question.number} af ${state.questionCount}</div></div>
      <div class="grid"><div class="stack">${question(state)}<div class="progress"><div style="width:${100*state.question.number/state.question.total}%"></div></div></div>
      <section class="panel stack">${countdown(state)}<div class="separator"></div>
        ${own.answer?`<div class="waiting"><div class="icon success">✓</div><h2>Svar afleveret!</h2><p class="muted">Jeres svar er registreret. Vent på, at alle hold er færdige.</p></div><div class="teacher-response"><strong>Jeres svar</strong><div class="answer">${escapeHtml(own.answer.text)}</div><span class="chip">Satsning: ${own.answer.wager} point</span></div>`:
        `<form id="answer-form" class="form"><label class="field">Jeres fælles svar<textarea id="answer-text" class="textarea" maxlength="600" placeholder="Skriv jeres svar her ..." required>${escapeHtml(draftAnswer)}</textarea></label>
          <div class="field"><span>Hvor sikre er I?</span><div class="wagers">${[1,2,3,4].map(n=>`<button type="button" class="wager ${draftWager===n?'selected':''}" data-wager="${n}" aria-pressed="${draftWager===n}"><strong>${n}</strong><span>${['Vi gætter','Lidt usikre','Ret sikre','Helt sikre'][n-1]}</span></button>`).join('')}</div></div>
          ${button(`Aflever svar · sats ${draftWager} point`,'primary','type="submit" id="submit-answer"')}
          <div id="message" class="error" hidden></div><p class="note">Svar kan ikke ændres efter aflevering. Kun holdkaptajnen skal svare.</p></form>`}
      </section></div>`;
    const f=document.querySelector('#answer-form');
    if(f) {
      document.querySelector('#answer-text').addEventListener('input',e=>{draftAnswer=e.target.value});
      f.addEventListener('submit',async e=>{
        e.preventDefault();if(busy)return;busy=true;
        const btn=document.querySelector('#submit-answer');if(btn)btn.disabled=true;
        try {
          await request(`/api/game/${encodeURIComponent(currentCode)}/answer`,{method:'POST',body:JSON.stringify({text:document.querySelector('#answer-text').value,wager:draftWager})});
          draftAnswer='';draftWager=2;await refresh(true);
        }catch(err){errorMessage(err.message);if(btn)btn.disabled=false;} finally{busy=false;}
      });
    }
  }
  function renderPlayerGrading(state) {
    setStatus('ELEV · BEDØMMELSE');
    root.innerHTML=`${sectionHeader('Svarene gennemgås','Quizmasteren bedømmer nu holdenes besvarelser.')}
      <div class="panel waiting"><div class="icon">⌛</div><h2>Nu kommer pointene snart</h2><p class="muted">${escapeHtml(state.ownTeam.name)} · Spørgsmål ${state.question.number} af 12</p>${state.ownTeam.answer?`<div class="teacher-response"><strong>Jeres besvarelse</strong><div class="answer">${escapeHtml(state.ownTeam.answer.text)}</div><span class="chip">Satsning: ${state.ownTeam.answer.wager} point</span></div>`:'<p>Jeres hold nåede ikke at aflevere denne runde.</p>'}</div>`;
  }
  function renderPlayerReview(state) {
    setStatus('ELEV · POINTSTILLING');
    const t=state.ownTeam;
    root.innerHTML=`${sectionHeader('Sådan ligger I!',`Efter spørgsmål ${state.question.number} af 12.`)}<div class="grid"><div class="panel stack"><h2>Pointstilling</h2>${scoreboard(state.teams)}</div><div class="panel waiting"><div class="icon">${t.lastPoints===null?'⌛':t.lastPoints>0?'🎉':t.lastPoints<0?'💪':'–'}</div><h2>${escapeHtml(t.name)}</h2><div class="wordmark">${number(t.lastPoints||0)} point</div><p class="muted">Denne runde</p><p class="note">Vent på, at læreren åbner næste spørgsmål.</p></div></div>`;
  }
  function renderPlayerFinished(state) {
    setStatus('ELEV · FINALE');
    const best=Math.max(...state.teams.map(t=>t.score||0));
    const winners=state.teams.filter(t=>t.score===best).map(t=>t.name);
    root.innerHTML=`<section class="results stack"><div class="text-center"><div class="wordmark">🏆</div><div class="eyebrow">ANATOMI-QUIZZEN ER SLUT</div><h1>${escapeHtml(winners.join(' & '))}</h1><p class="muted">${winners.length>1?'Vinderne':'Vinderen'} med ${number(best)} point</p></div><div class="panel stack"><h2>Endelig stilling</h2>${scoreboard(state.teams)}</div></section>`;
  }
  function renderPlayer(state) {
    if (!state.ownTeam) { renderJoin();return; }
    if (state.phase==='lobby') renderPlayerLobby(state);
    else if (state.phase==='question') renderPlayerQuestion(state);
    else if (state.phase==='grading') renderPlayerGrading(state);
    else if (state.phase==='review') renderPlayerReview(state);
    else renderPlayerFinished(state);
  }
  function timeTick() {
    const el=document.querySelector('#timer');if(!el)return;
    const left=Math.max(0,Math.ceil((Number(el.dataset.deadline)-Date.now())/1000));
    el.textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;
    el.classList.toggle('urgent',left<=15);
  }
  async function refresh(force=false) {
    if(view==='home'||!currentCode||view==='teacher'&&!hostToken) return;
    if(networkIssue && !force) {} // transient offline state is retried below
    try {
      const url=`/api/game/${encodeURIComponent(currentCode)}${view==='teacher'?'/host':''}`;
      const data=await request(url);
      networkIssue=false;
      const nextSig=JSON.stringify(data);
      if(force||signature!==nextSig) {
        // Clear drafts only when a new question becomes active.
        if(latest?.question?.number!==data.question?.number){draftAnswer='';draftWager=2;}
        signature=nextSig;latest=data;
        if(view==='teacher')renderHost(data);
        else renderPlayer(data);
      }
      timeTick();
    } catch (err) {
      if (/ikke fundet|quizmaster|Kun quizmaster/.test(err.message) && view==='teacher') {
        localStorage.removeItem(hostKey);currentCode='';hostToken='';signature='';latest=null;renderCreateHost();
      } else if (view==='play' && /ikke fundet/.test(err.message)) {
        currentCode='';teamToken='';signature='';latest=null;renderJoin();errorMessage('Spilkoden findes ikke. Prøv igen.');
      } else if (!networkIssue) {networkIssue=true;errorMessage('Forbindelsen blev afbrudt. Der forsøges automatisk igen.');}
    }
  }
  async function action(name, el) {
    if(name==='copy-link'||name==='copy-code'||name==='copy-results') {
      const txt=name==='copy-link'?joinUrl():name==='copy-code'?currentCode:latest.teams.slice().sort((a,b)=>b.score-a.score).map((t,i)=>`${i+1}. ${t.name}: ${t.score} point`).join('\n');
      try{await navigator.clipboard.writeText(txt);el.textContent='✓ Kopieret';setTimeout(()=>{if(el.isConnected)el.textContent=name==='copy-link'?'Kopiér elevlink':name==='copy-code'?'Kopiér kode':'Kopiér slutresultat';},1500);}catch{errorMessage('Kopiering er ikke tilgængelig. Marker teksten og kopiér den manuelt.');}
      return;
    }
    if(name==='reset-host') {
      if(latest && !confirm('Opret et nyt spil? Det gamle spil kan ikke styres fra denne browser bagefter.'))return;
      localStorage.removeItem(hostKey);currentCode='';hostToken='';latest=null;signature='';renderCreateHost();return;
    }
    if(name==='restart' && !confirm('Genstart quizzen? Alle svar og point slettes. Hold og spilkode beholdes.'))return;
    if(busy)return;busy=true;el.disabled=true;
    try{
      const suffix=name==='grade'?'grade':name;
      const body=name==='grade'?{teamId:el.dataset.team,correct:el.dataset.correct==='true'}:{};
      await request(`/api/game/${encodeURIComponent(currentCode)}/${suffix}`,{method:'POST',body:JSON.stringify(body)});
      await refresh(true);
    }catch(err){errorMessage(err.message);el.disabled=false;}finally{busy=false;}
  }
  document.addEventListener('click',e=>{
    const actionBtn=e.target.closest('[data-action]');if(actionBtn){action(actionBtn.dataset.action,actionBtn);return;}
    const wagerBtn=e.target.closest('[data-wager]');if(wagerBtn){draftWager=Number(wagerBtn.dataset.wager);document.querySelectorAll('[data-wager]').forEach(x=>{x.classList.toggle('selected',Number(x.dataset.wager)===draftWager);x.setAttribute('aria-pressed',String(Number(x.dataset.wager)===draftWager));});const b=document.querySelector('#submit-answer');if(b)b.textContent=`Aflever svar · sats ${draftWager} point`;}
  });
  if(currentRoute()==='home')renderHome();
  else if(currentRoute()==='teacher'){if(!hostToken)renderCreateHost();else refresh(true);}
  else {if(!currentCode||!teamToken)renderJoin();else refresh(true);}
  setInterval(()=>{if(!document.hidden)refresh();},1600);
  setInterval(timeTick,250);
})();
