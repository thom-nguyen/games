export type Category = {
  id: string
  name: string
  points: number
}

export type Answer = {
  text: string
  aliases: string[]
  categoryId: string
}

export type Question = {
  prompt: string
  answers: Answer[]
}

export type KrillaurenGame = {
  format: 'krillion'
  version: 1
  title: string
  description: string
  seconds: number
  categories: Category[]
  questions: Question[]
}

export type GuessRecord = {
  question: string
  guess: string
  answer: string | null
  points: number
}

export type PresenterRun = {
  id: string
  username: string
  score: number
  guesses: GuessRecord[]
  startedAt: string
  completedAt: string | null
}

export const starterGame: KrillaurenGame = {
  format: 'krillion',
  version: 1,
  title: 'The Big Little Quiz',
  description: 'A quick round of questions for curious minds.',
  seconds: 25,
  categories: [
    { id: 'easy', name: 'Little splash', points: 10 },
    { id: 'medium', name: 'Getting deeper', points: 25 },
    { id: 'hard', name: 'Krillaurenaire', points: 50 },
  ],
  questions: [
    {
      prompt: 'Name a planet in our solar system.',
      answers: [
        { text: 'Earth', aliases: ['Terra'], categoryId: 'easy' },
        { text: 'Mars', aliases: [], categoryId: 'easy' },
        { text: 'Jupiter', aliases: [], categoryId: 'medium' },
        { text: 'Saturn', aliases: [], categoryId: 'medium' },
        { text: 'Neptune', aliases: [], categoryId: 'hard' },
      ],
    },
    {
      prompt: 'Name a piece in standard chess.',
      answers: [
        { text: 'King', aliases: [], categoryId: 'easy' },
        { text: 'Queen', aliases: [], categoryId: 'easy' },
        { text: 'Pawn', aliases: [], categoryId: 'easy' },
        { text: 'Knight', aliases: [], categoryId: 'medium' },
        { text: 'Bishop', aliases: [], categoryId: 'medium' },
        { text: 'Rook', aliases: [], categoryId: 'hard' },
      ],
    },
  ],
}

export function normalizeAnswer(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/g, ' ')
}

export function findAnswer(question: Question, guess: string) {
  const normalized = normalizeAnswer(guess)
  return question.answers.find((answer) =>
    [answer.text, ...answer.aliases].some((candidate) => normalizeAnswer(candidate) === normalized),
  )
}

function isOneTypoAway(first: string, second: string) {
  if (first === second || Math.abs(first.length - second.length) > 1) return false
  let firstIndex = 0
  let secondIndex = 0
  let differences = 0
  while (firstIndex < first.length && secondIndex < second.length) {
    if (first[firstIndex] === second[secondIndex]) {
      firstIndex += 1
      secondIndex += 1
      continue
    }
    differences += 1
    if (differences > 1) return false
    if (first.length === second.length) {
      if (first[firstIndex] === second[secondIndex + 1] && first[firstIndex + 1] === second[secondIndex]) {
        firstIndex += 2
        secondIndex += 2
      } else {
        firstIndex += 1
        secondIndex += 1
      }
    } else if (first.length > second.length) {
      firstIndex += 1
    } else {
      secondIndex += 1
    }
  }
  if (firstIndex < first.length || secondIndex < second.length) differences += 1
  return differences === 1
}

export function findAnswerSuggestions(question: Question, guess: string) {
  const normalized = normalizeAnswer(guess)
  if (!normalized) return []
  return question.answers.filter((answer) =>
    [answer.text, ...answer.aliases].some((candidate) => isOneTypoAway(normalized, normalizeAnswer(candidate))),
  )
}

export function validateGame(game: KrillaurenGame) {
  if (!game || game.format !== 'krillion' || game.version !== 1) {
    throw new Error('This is not a supported Krillauren game pack.')
  }
  if (typeof game.title !== 'string' || typeof game.description !== 'string') {
    throw new Error('Add a title and description to your game.')
  }
  if (!Array.isArray(game.categories) || !Array.isArray(game.questions)) {
    throw new Error('A game needs scoring tiers and questions.')
  }
  if (!game.title.trim()) throw new Error('Give your game a title first.')
  if (game.title.length > 120 || game.description.length > 300) {
    throw new Error('Keep the title under 120 characters and the description under 300.')
  }
  if (!Number.isInteger(game.seconds) || game.seconds < 5 || game.seconds > 180) {
    throw new Error('Set a question timer between 5 and 180 seconds.')
  }
  if (game.categories.length > 50 || game.questions.length > 100) {
    throw new Error('A game can have up to 50 scoring tiers and 100 questions.')
  }
  if (!game.categories.length) throw new Error('Add at least one scoring tier.')
  if (!game.questions.length) throw new Error('Add at least one question.')
  if (game.categories.some((category) => !category || typeof category.id !== 'string' || typeof category.name !== 'string' || !category.name.trim() || !Number.isFinite(category.points) || category.points < 0)) {
    throw new Error('Every scoring tier needs a name and a non-negative point value.')
  }
  if (game.questions.some((question) => !question || typeof question.prompt !== 'string' || !Array.isArray(question.answers) || !question.prompt.trim() || !question.answers.some((answer) => typeof answer?.text === 'string' && answer.text.trim()))) {
    throw new Error('Every question needs a prompt and at least one answer.')
  }
  for (const question of game.questions) {
    if (question.answers.length > 200) throw new Error('A question can have up to 200 accepted answers.')
    if (question.answers.some((answer) => !answer || typeof answer.text !== 'string' || answer.text.length > 150 || !Array.isArray(answer.aliases))) {
      throw new Error('Keep each accepted answer under 150 characters.')
    }
    if (question.answers.some((answer) => !game.categories.some((category) => category.id === answer.categoryId))) {
      throw new Error('Choose a scoring tier for every answer.')
    }
  }
}

export function exportGameHtml(game: KrillaurenGame) {
  const json = JSON.stringify(game).replace(/</g, '\\u003c')
  const script = [
    "const game=JSON.parse(document.getElementById('game-data').textContent),root=document.getElementById('app');",
    "let index=0,score=0,seconds=game.seconds,timer=null,name='';",
    "function safe(s){return String(s).replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]))}",
    "function shell(content){root.innerHTML='<header><a href=\"https://games.loudstreets.com\">GAMES</a><span>KRILLAUREN</span></header>'+content}",
    "function home(){shell('<main><p class=\"eyebrow\">A LITTLE GAME OF KNOWING</p><h1>'+safe(game.title)+'</h1><p>'+safe(game.description)+'</p><form id=\"start\"><label>Your name<input name=\"name\" maxlength=\"40\" required autocomplete=\"nickname\"></label><button>Start playing</button></form></main>');document.getElementById('start').onsubmit=e=>{e.preventDefault();name=new FormData(e.target).get('name').trim();question()}}",
    "function question(){if(index>=game.questions.length)return done();const q=game.questions[index];seconds=game.seconds;shell('<main><p class=\"eyebrow\">QUESTION '+(index+1)+' / '+game.questions.length+' · '+score+' POINTS</p><h1>'+safe(q.prompt)+'</h1><p id=\"clock\" class=\"clock\">'+seconds+'</p><form id=\"guess\"><input name=\"guess\" maxlength=\"120\" placeholder=\"Your answer\" required autofocus><button>Lock it in</button></form><p id=\"feedback\" class=\"feedback\"></p></main>');document.getElementById('guess').onsubmit=e=>{e.preventDefault();clearInterval(timer);const value=new FormData(e.target).get('guess').trim(),key=s=>s.normalize('NFKC').toLocaleLowerCase().trim().replace(/\\s+/g,' '),answer=q.answers.find(a=>[a.text,...a.aliases].some(x=>key(x)===key(value)));if(answer)score+=game.categories.find(c=>c.id===answer.categoryId).points;document.getElementById('feedback').innerHTML=answer?'Correct — '+safe(answer.text)+'!':'Not quite this time.';setTimeout(()=>{index++;question()},1200)};timer=setInterval(()=>{seconds--;const clock=document.getElementById('clock');if(clock)clock.textContent=seconds;if(seconds<=0){clearInterval(timer);document.getElementById('feedback').textContent='Time is up.';setTimeout(()=>{index++;question()},1000)}},1000)}",
    "function done(){shell('<main><p class=\"eyebrow\">DIVE COMPLETE · '+safe(name)+'</p><h1>'+score+' points</h1><p>Thanks for playing '+safe(game.title)+'.</p><button id=\"again\">Play again</button></main>');document.getElementById('again').onclick=()=>{index=0;score=0;home()}}",
    "home();",
  ].join('')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(game.title)}</title>
<style>*{box-sizing:border-box}body{margin:0;background:#081426;color:#e7eefb;font:17px/1.6 system-ui,sans-serif}header{display:flex;justify-content:space-between;padding:24px max(24px,calc((100vw - 900px)/2));border-bottom:1px solid #263953;letter-spacing:.14em;font-size:12px;color:#a8b8d2}header a{color:inherit;text-decoration:none}main{max-width:760px;margin:12vh auto;padding:24px}h1{font-size:clamp(38px,7vw,72px);line-height:1.04;letter-spacing:-.05em;margin:12px 0 20px}p{color:#adbad0}.eyebrow{font-size:12px;letter-spacing:.15em;color:#79b8ff}form{display:flex;gap:12px;flex-wrap:wrap;margin-top:32px}label{display:grid;gap:8px;flex:1;min-width:220px}input{font:inherit;padding:14px;border:1px solid #344a67;border-radius:6px;background:#0c1930;color:white}button{font:inherit;font-weight:700;padding:14px 20px;border:0;border-radius:6px;background:#79b8ff;color:#071426;cursor:pointer}.clock{font-size:36px;color:#79b8ff}.feedback{min-height:28px}@media(max-width:600px){main{margin:8vh auto}form button{width:100%}}</style></head>
<body><div id="app"></div>
<script id="game-data" type="application/json">${json}</script><script>${script}</script></body></html>`
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}
