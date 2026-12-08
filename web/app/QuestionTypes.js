export const types={mc:'Multiple choice',ms:'Multiple select',tf:'True or false',id:'Identification',seq:'Sequencing'};
export const kind=q=>q[3]?.type||'mc';
const norm=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ');
export function keys(q){return kind(q)==='ms'?(Array.isArray(q[2])?q[2]:[q[2]]):[q[2]]}
export function valid(q){const a=q[1],t=kind(q);return !!norm(q[0])&&a.length>0&&a.every(x=>norm(x))&&new Set(a.map(norm)).size===a.length&&(t==='id'||t==='seq'||(t==='ms'?keys(q).length>=2&&keys(q).length<a.length&&keys(q).every(k=>Number.isInteger(k)&&k>=0&&k<a.length):Number.isInteger(q[2])&&q[2]>=0&&q[2]<a.length))&&(t==='tf'?a.length===2:t==='id'?true:a.length===4)}
export function correct(q,a){if(a===null||a===undefined||a===-1)return false;switch(kind(q)){case 'id':return q[1].some(x=>norm(x)===norm(a));case 'ms':return Array.isArray(a)&&a.length===keys(q).length&&keys(q).every(x=>a.includes(x));case 'seq':return Array.isArray(a)&&a.length===q[1].length&&a.every((x,i)=>x===i);default:return a===q[2]}}
export function answerText(q,a){if(a===null||a===undefined||a===-1)return 'No answer';return kind(q)==='id'?String(a):Array.isArray(a)?a.map(i=>q[1][i]).join(kind(q)==='seq'?' → ':', '):q[1][a]??'No answer'}
export function solution(q){return kind(q)==='id'?q[1].join(' / '):kind(q)==='seq'?q[1].join(' → '):(Array.isArray(keys(q))?keys(q):[keys(q)]).map(i=>q[1][i]).join(', ')}
export function changeType(q,t){if(kind(q)===t)return q;const m={...q[3],type:t,options:{}};return [q[0],t==='tf'?['True','False']:t==='id'?['']:Array.from({length:4},()=>''),t==='ms'?[0,1]:0,m]}

export const points=q=>{const n=Number(q[3]?.points??1);return Number.isFinite(n)?Math.max(0,Math.min(10000,Math.round(n))):1};
export const totalPoints=quiz=>quiz.questions.reduce((sum,q)=>sum+points(q),0);

export const DEFAULT_QUESTION_TIME = 20;
export const MIN_QUESTION_TIME = 5;
export const MAX_QUESTION_TIME = 300;

export function parseQuestionTime(value) {
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= MIN_QUESTION_TIME && seconds <= MAX_QUESTION_TIME ? seconds : null;
}

export function sharedQuestionTime(questions) {
  return parseQuestionTime(questions[0]?.[3]?.time) ?? DEFAULT_QUESTION_TIME;
}

export function withSharedQuestionTime(questions, seconds = sharedQuestionTime(questions)) {
  return questions.map(([text, choices, answer, meta]) => [text, choices, answer, {...meta, time: seconds}]);
}

export const accuracy=r=>r.total?((r.correctCount??r.score)/r.total):0;
export const scoreText=r=>`${r.score}/${r.maxPoints??r.total}`;
