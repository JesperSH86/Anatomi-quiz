'use strict';

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const questions = require('./questions.json');

const app = express();
const PORT = process.env.PORT || 3000;
app.disable('x-powered-by');
app.use(express.json({limit: '24kb'}));
app.use(express.static(path.join(__dirname, 'public'), {index: 'index.html', maxAge: 0}));
const sessions = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode() {
  let code;
  do { code = Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join(''); }
  while (sessions.has(code));
  return code;
}
function token() { return crypto.randomBytes(24).toString('hex'); }
function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}
function fail(res, status, message) { return res.status(status).json({error: message}); }
function sessionFor(req, res) {
  const code = cleanText(req.params.code, 8).toUpperCase();
  const session = sessions.get(code);
  if (!session) { fail(res, 404, 'Spillet blev ikke fundet. Tjek spilkoden.'); return null; }
  return session;
}
function hostFor(req, res) {
  const s = sessionFor(req, res);
  if (!s) return null;
  const provided = cleanText(req.get('x-host-token'), 100);
  if (!provided || provided !== s.hostToken) { fail(res, 403, 'Kun quizmasteren kan gøre dette.'); return null; }
  return s;
}
function teamFor(req, res) {
  const s = sessionFor(req, res);
  if (!s) return null;
  const provided = cleanText(req.get('x-team-token'), 100);
  const t = s.teams.find(x => x.token === provided);
  if (!provided || !t) { fail(res, 403, 'Du skal tilslutte dit hold igen.'); return null; }
  return {s,t};
}
function currentQuestion(s) {
  if (s.index < 0 || s.index >= questions.length) return null;
  return {number: s.index + 1, total: questions.length, ...questions[s.index]};
}
function sum(t) { return Object.values(t.grades).reduce((a,v) => a + v,0); }
function publicTeam(t, s) {
  const result = {id:t.id,name:t.name,score:sum(t),submitted:Boolean(t.answers[s.index])};
  if (s.phase === 'review' || s.phase === 'finished') {
    result.lastPoints = t.grades[s.index] ?? null;
  }
  return result;
}
function publicState(s, requestingTeam) {
  const question = currentQuestion(s);
  const showResults = s.phase === 'review' || s.phase === 'finished';
  return {
    code: s.code, phase:s.phase, question, questionCount:questions.length,
    maxTeams:s.maxTeams, count:s.teams.length, deadline:s.phase==='question'?s.deadline:null,
    teams: s.teams.map(t => ({id:t.id,name:t.name,score:showResults?sum(t):null,submitted: Boolean(t.answers[s.index]),lastPoints:showResults ? (t.grades[s.index] ?? null) : null})),
    ownTeam: requestingTeam ? { id: requestingTeam.id, name: requestingTeam.name,
      answer: requestingTeam.answers[s.index] ? {text:requestingTeam.answers[s.index].text,wager:requestingTeam.answers[s.index].wager}:null,
      score: showResults ? sum(requestingTeam) : null,
      lastPoints: showResults ? (requestingTeam.grades[s.index] ?? null) : null } : null
  };
}
function hostState(s) {
  return {
    ...publicState(s),
    teams:s.teams.map(t=>({id:t.id,name:t.name,score:sum(t),
      answer:t.answers[s.index]||null, grade:t.grades[s.index]??null,
      history:questions.map((q,i)=>({question:i+1,answer:t.answers[i]||null,points:t.grades[i]??null}))})),
    answerGuide: s.index>=0 ? (questions[s.index].guide || '') : ''
  };
}
function expireQuestion(s) {
  if (s.phase === 'question' && Date.now() >= s.deadline) {
    s.phase='grading'; s.deadline=null;
  }
}
app.get('/api/health', (_, res) => res.json({ok:true}));
app.post('/api/game', (req,res)=>{
  const maxTeams = Number(req.body?.maxTeams ?? 6);
  const seconds = Number(req.body?.seconds ?? 90);
  if (!Number.isInteger(maxTeams) || maxTeams<2 || maxTeams>12) return fail(res,400,'Vælg mellem 2 og 12 hold.');
  if (!Number.isInteger(seconds) || seconds<30 || seconds>300) return fail(res,400,'Vælg mellem 30 og 300 sekunder.');
  const s = {code:randomCode(),hostToken:token(),maxTeams,seconds,teams:[],index:-1,phase:'lobby',deadline:null,createdAt:Date.now()};
  sessions.set(s.code,s);
  return res.json({code:s.code,hostToken:s.hostToken,seconds:s.seconds});
});
app.get('/api/game/:code', (req,res)=>{
  const s=sessionFor(req,res); if (!s) return;
  expireQuestion(s);
  const t=s.teams.find(x=>x.token===req.get('x-team-token'));
  return res.json(publicState(s,t));
});
app.get('/api/game/:code/host', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  expireQuestion(s);
  return res.json(hostState(s));
});
app.post('/api/game/:code/join', (req,res)=>{
  const s=sessionFor(req,res); if (!s) return;
  if (s.phase!=='lobby') return fail(res,409,'Spillet er begyndt. Bed læreren om at starte en ny quiz.');
  if (s.teams.length>=s.maxTeams) return fail(res,409,'Der er ikke plads til flere hold.');
  const name=cleanText(req.body?.name,32);
  if (name.length<2) return fail(res,400,'Indtast et holdnavn på mindst 2 tegn.');
  if (s.teams.some(t=>t.name.toLocaleLowerCase('da-DK')===name.toLocaleLowerCase('da-DK')))
    return fail(res,409,'Holdnavnet er allerede taget. Vælg et andet.');
  const t={id:crypto.randomUUID(),token:token(),name,answers:{},grades:{}};
  s.teams.push(t);
  return res.json({teamToken:t.token,teamId:t.id,name:t.name});
});
app.post('/api/game/:code/answer', (req,res)=>{
  const pair=teamFor(req,res); if (!pair) return;
  const {s,t}=pair;
  expireQuestion(s);
  if (s.phase!=='question') return fail(res,409,'Der er ikke åbent for svar lige nu.');
  if (t.answers[s.index]) return fail(res,409,'Holdet har allerede afleveret.');
  const text=cleanText(req.body?.text,600);
  const wager=Number(req.body?.wager);
  if (!text) return fail(res,400,'Skriv jeres svar.');
  if (![1,2,3,4].includes(wager)) return fail(res,400,'Vælg en satsning mellem 1 og 4.');
  t.answers[s.index]={text,wager,receivedAt:Date.now()};
  return res.json({ok:true});
});
app.post('/api/game/:code/restart', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  for (const t of s.teams) { t.answers={}; t.grades={}; }
  s.index=-1; s.phase='lobby'; s.deadline=null; s.createdAt=Date.now();
  return res.json({ok:true});
});
app.post('/api/game/:code/start', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  if (s.phase!=='lobby') return fail(res,409,'Spillet er allerede startet.');
  if (s.teams.length===0) return fail(res,409,'Mindst ét hold skal være med, før du kan starte.');
  s.index=0; s.phase='question'; s.deadline=Date.now()+s.seconds*1000;
  return res.json({ok:true});
});
app.post('/api/game/:code/close', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  expireQuestion(s);
  if (s.phase!=='question' && s.phase!=='grading') return fail(res,409,'Spørgsmålet er ikke åbent.');
  s.phase='grading';s.deadline=null;return res.json({ok:true});
});
app.post('/api/game/:code/grade', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  if (s.phase!=='grading') return fail(res,409,'Luk først for svar.');
  const t=s.teams.find(x=>x.id===req.body?.teamId);
  if (!t) return fail(res,404,'Holdet findes ikke.');
  const answer=t.answers[s.index];
  if (!answer) return fail(res,409,'Holdet har ikke afleveret.');
  if (typeof req.body?.correct !== 'boolean') return fail(res,400,'Vælg korrekt eller forkert.');
  t.grades[s.index]=(req.body.correct?1:-1)*answer.wager;
  return res.json({ok:true,score:sum(t)});
});
app.post('/api/game/:code/reveal', (req,res)=>{
  const s=hostFor(req,res); if (!s) return;
  if (s.phase!=='grading') return fail(res,409,'Luk først for svar.');
  const ungraded=s.teams.filter(t=>t.answers[s.index] && t.grades[s.index]===undefined);
  if (ungraded.length) return fail(res,409,'Bedøm alle afleverede svar først.');
  s.phase='review';return res.json({ok:true});
});
app.post('/api/game/:code/next', (req,res)=>{
  const s=hostFor(req,res);if (!s) return;
  if (s.phase!=='review') return fail(res,409,'Vis først pointstillingen.');
  if (s.index>=questions.length-1) {s.phase='finished';s.deadline=null;return res.json({ok:true});}
  s.index++;s.phase='question';s.deadline=Date.now()+s.seconds*1000;
  return res.json({ok:true});
});
// Free Render instances may restart or sleep; sessions reside in server memory.
setInterval(()=>{
  const now=Date.now();
  for (const [code,s] of sessions) {
    expireQuestion(s);
    if (now-s.createdAt>24*60*60*1000) sessions.delete(code);
  }
},1000).unref();

app.use((err,req,res,next)=>{
  if (err?.type==='entity.parse.failed') return fail(res,400,'Ugyldige data.');
  if (err?.type==='entity.too.large') return fail(res,413,'Besvarelsen er for lang.');
  console.error(err);
  return fail(res,500,'Der opstod en serverfejl.');
});
app.listen(PORT,'0.0.0.0',()=>console.log(`Anatomi-quiz kører på port ${PORT}`));

// Browser routes (the landing page, teacher console and player console share one script).
app.get(['/teacher', '/play'], (req,res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
