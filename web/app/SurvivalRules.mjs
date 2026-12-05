// Pure rules shared by the gameplay HUD and results.
export function survivalStats(questions, answers, used, isCorrect, points){
 let lives=3,streak=0,longest=0,score=0,earned=0;
 for(let i=0;i<=answers.length;i++){
  if(used?.[i]==='life')lives=Math.min(3,lives+1);
  if(i===answers.length)break;
  if(used?.[i]==='skip'){streak=0;continue;}
  if(isCorrect(questions[i],answers[i])){streak++;longest=Math.max(longest,streak);score+=points(questions[i])*Math.min(4,1+Math.floor(streak/3));if(streak%3===0)earned++;}
  else{lives=Math.max(0,lives-1);streak=0;}
 }
 return {lives,streak,longest,score,combo:Math.min(4,1+Math.floor(streak/3)),available:Math.max(0,earned-Object.keys(used||{}).length)};
}
export const difficultyRank=q=>({easy:0,medium:1,hard:2}[q[3]?.difficulty]??1);
export function survivalTime(base,index){return Math.max(5,base-Math.floor(index/3)*3);}
