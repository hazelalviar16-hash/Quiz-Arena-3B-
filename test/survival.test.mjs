import {test} from 'node:test';import assert from 'node:assert/strict';import {survivalStats,survivalTime,difficultyRank} from '../web/app/SurvivalRules.mjs';
const q=Array.from({length:12},()=>['Q',['A','B'],0,{points:10}]);const stats=(answers,used={})=>survivalStats(q,answers,used,(x,a)=>x[2]===a,x=>x[3].points);
test('three misses consume all lives',()=>assert.equal(stats([1,-1,1]).lives,0));
test('three correct earn a card and increase score',()=>assert.deepEqual(stats([0,0,0]),{lives:3,streak:3,longest:3,score:40,combo:2,available:1}));
test('skip protects one life and resets combo',()=>{let r=stats([0,0,0,-1],{3:'skip'});assert.equal(r.lives,3);assert.equal(r.streak,0);assert.equal(r.available,0)});
test('restore life before answer',()=>assert.equal(stats([0,0,0,1,0],{4:'life'}).lives,3));
test('time boost consumes card',()=>assert.equal(stats([0,0,0],{3:'time'}).available,0));
test('timer floor and difficulty order',()=>{assert.equal(survivalTime(30,3),27);assert.equal(survivalTime(10,99),5);assert.equal(difficultyRank(['q',[],0,{difficulty:'easy'}]),0);assert.equal(difficultyRank(['q',[],0]),1)});
