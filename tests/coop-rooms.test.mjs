import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newGame,gameAction,gameView} from '../dist-server/minigames.js';
import {ttsPilihanEntries} from '../dist-server/tts-pilihan.js';
import {wordSearchPath} from '../dist-server/word-search-grid.js';
const act=(g,id,type,data={},dm=false)=>gameAction(g,id,dm,{type,...data});
const find = (g, id, { start, end }) => act(g, id, 'coop:word', { start: end, end: start, round: g.round });
test('two-room puzzle enforces teams, hides other room, exchanges keys and finishes without circular locks',()=>{
 const g=newGame('c','cooprooms');
 assert.ok(act(g,'gm','start',{},true));
 assert.ok(act(g,'gm','coop:assign',{teams:[['a','b'],['b','d']]},true));
 assert.equal(act(g,'gm','coop:assign',{teams:[['a','b'],['c','d']]},true),null);
 assert.equal(act(g,'gm','start',{},true),null);
 const puzzle = g.coop.wordSearch;
 assert.equal(puzzle.clues.length, Math.ceil(ttsPilihanEntries.length / 2));
 assert.equal(new Set(puzzle.clues.map(({text}) => text)).size, puzzle.clues.length);
 for (const {id,word} of puzzle.solutions) {
  assert.ok(ttsPilihanEntries.some(({clue,answer}) => clue === puzzle.clues[id].text && answer === word));
 }
 assert.ok(find(g,'c',puzzle.solutions[0]));
 assert.ok(act(g,'a','coop:word',{...puzzle.solutions[0],round:g.round-1}));
 assert.ok(act(g,'a','coop:cipher',{answer:'anything'}));
 assert.ok(act(g,'x','coop:seat',{seat:0,name:'ANI'}));
 let a=gameView(g,'a',false),b=gameView(g,'c',false),x=gameView(g,'x',false);
 assert.ok(a.coop.wordSearch);assert.equal(a.coop.cipher,undefined);assert.equal(b.coop.wordSearch,undefined);assert.equal(x.coop.cipher,undefined);assert.equal(x.coop.seats.length,0);
 assert.ok(!('solutions' in a.coop.wordSearch));
 assert.deepEqual(b.coop.wordProgress,{found:0,total:10});
 assert.equal(x.coop.wordSearch,undefined);
 const first='FANI BERADA DUA KURSI SEARAH JARUM JAM DARI EKA';
 assert.equal(act(g,'c','coop:cipher',{answer:first}),null);
 // Tidak ada sandi Vigenère lagi: setelah Morse, tim sandi langsung ke Transposisi.
 assert.equal(g.coop.cipherStage,1);
 for(const solution of puzzle.solutions.slice(0,4)) assert.equal(find(g,'a',solution),null);
 assert.equal(gameView(g,'a',false).coop.clues.filter(c=>c.startsWith('🔒')).length,2);
 assert.equal(find(g,'b',puzzle.solutions[4]),null);
 assert.equal(find(g,'a',puzzle.solutions[4]),null);
 assert.deepEqual(gameView(g,'c',false).coop.wordProgress,{found:5,total:10});
 assert.equal(gameView(g,'a',false).coop.clues.filter(c=>c.startsWith('🔒')).length,1);
 assert.ok(gameView(g,'a',false).coop.clues.some(c=>c.includes('DARI KURSI ANI KE KURSI BUDI, ADA TEPAT DUA ORANG')));
 const last = gameView(g,'c',false).coop;
 assert.match(last.cipher, /Transposisi/);
 assert.doesNotMatch(last.cipher, /Vigenere/);
 assert.equal(last.fragments.length, 9);
 assert.equal(new Set(last.fragments.map(f => f.name)).size, 9);
 assert.ok(last.fragments.every(f => /^\d{2}$/.test(f.text)));
 assert.equal(new Set(last.fragments.map(f => f.text)).size, 9);
 assert.equal(gameView(g,'a',false).coop.fragments, undefined);
 assert.equal(gameView(g,'x',false).coop.fragments, undefined);
 assert.ok(act(g,'d','coop:cipher',{answer:last.fragments.map(f => f.text).join('')}));
 const alphabetical=['ANI','BUDI','CITRA','DODI','EKA','FANI','GALIH','HANA','IWAN'];
 for(const [seat,name] of alphabetical.entries())assert.equal(act(g,'b','coop:seat',{seat,name}),null);
 assert.equal(g.coop.seatDone,false);
 for(let seat=0;seat<9;seat++)act(g,'b','coop:seat',{seat,name:''});
 const names=['HANA','CITRA','IWAN','ANI','GALIH','EKA','BUDI','FANI','DODI'];
 assert.notDeepEqual(last.fragments.map(f => f.name), names);
 const code = names.map(name => last.fragments.find(f => f.name === name).text).join('');
 assert.match(code, /^\d{18}$/);
 assert.notEqual(code, last.fragments.map(f => f.text).join(''));
 assert.doesNotMatch(gameView(g,'a',false).coop.reward || '', /Vigenere/);
 for(const [seat,name] of names.entries())assert.equal(act(g,'b','coop:seat',{seat,name}),null);
 assert.ok(gameView(g,'a',false).coop.reward);assert.equal(gameView(g,'c',false).coop.reward,undefined);
 for (const answer of ['CAHAYA FAJAR', '', code.slice(0, -1), code + '0', last.fragments.map(f => f.text).join('')]) {
  assert.ok(act(g,'d','coop:cipher',{answer}));
  assert.equal(g.coop.cipherStage, 1);
 }
 assert.equal(act(g,'d','coop:cipher',{answer:code.match(/.{2}/g).join(' ')}),null);
 assert.ok(gameView(g,'c',false).coop.clues.includes(code));
 assert.ok(act(g,'a','coop:final',{answer:code}));
 for(const solution of puzzle.solutions.slice(5)) assert.equal(find(g,'b',solution),null);
 // Semua kata ditemukan: kedua petunjuk tambahan terbuka.
 assert.ok(gameView(g,'a',false).coop.clues.some(c=>c.includes('DARI KURSI ANI KE KURSI BUDI, ADA TEPAT DUA ORANG')));
 assert.ok(gameView(g,'a',false).coop.clues.some(c=>/DODI BERADA DUA KURSI SEARAH JARUM JAM DARI BUDI/.test(c)));
 assert.ok(!gameView(g,'a',false).coop.clues.some(c=>c.startsWith('🔒')));
 for (const answer of ['CAHAYA FAJAR', 'wrong', '', code.slice(0, -1), code + '0']) {
  assert.ok(act(g,'a','coop:final',{answer}));
  assert.equal(g.phase, 'open');
 }
 assert.equal(act(g,'a','coop:final',{answer:code.match(/.{2}/g).join(' ')}),null);assert.equal(g.phase,'finished');
 assert.equal(act(g,'gm','reset',{},true),null);assert.equal(g.coop,undefined);
});

test('actual seating constraints have one solution; neither room alone determines it',async()=>{
 const {seatRules,seatSolution}=await import('../dist-server/seat-puzzle.js');
 const names=['ANI','BUDI','CITRA','DODI','EKA','FANI','GALIH','HANA','IWAN'];
 const solutions=[],counts={chairs:0,cipher:0};let checked=0;
 function matches(rule,p){const a=p.indexOf(rule.a);if(rule.kind==='seat')return a===rule.value;const b=p.indexOf(rule.b);return rule.kind==='clockwise'?(b-a+9)%9===rule.value:Math.min((b-a+9)%9,(a-b+9)%9)===rule.value;}
 function visit(prefix,left){if(!left.length){checked++;if(seatRules.every(r=>matches(r,prefix)))solutions.push(prefix);for(const room of ['chairs','cipher'])if(seatRules.filter(r=>room==='chairs'?r.room!=='morse':r.room==='morse').every(r=>matches(r,prefix)))counts[room]++;return;}for(const name of left)visit([...prefix,name],left.filter(n=>n!==name));}
 visit([],names);assert.equal(checked,362880);assert.equal(solutions.length,1);assert.deepEqual(solutions[0],seatSolution);assert.ok(counts.chairs>1);assert.ok(counts.cipher>1);assert.notDeepEqual(seatSolution,names);
});
test('GM mendapat kunci jawaban lengkap Dua Ruangan, pemain tidak', () => {
 const g = newGame('k', 'cooprooms');
 assert.equal(act(g, 'gm', 'coop:assign', { teams: [['a', 'b'], ['c', 'd']] }, true), null);
 assert.equal(act(g, 'gm', 'start', {}, true), null);
 const key = gameView(g, 'gm', true).coop.key;
 assert.deepEqual(key.map(s => s.title.split(' ')[0]), ['Cari', 'Susunan', 'Petunjuk', 'Sandi', 'Sandi']);
 const text = JSON.stringify(key);
 for (const {id,word} of g.coop.wordSearch.solutions) assert.ok(key[0].lines.includes(`${id+1}: ${word}`));
 assert.ok(text.includes('Kursi 1: HANA') && !text.includes('Vigen') && text.includes('832659147238954761'));
 for (const id of ['a', 'c', 'x']) assert.equal(gameView(g, id, false).coop.key, undefined);
});

test('an active TTS round retains its clues and turns into Cari Kata on a new round', () => {
 const game = newGame('legacy', 'cooprooms');
 const crossword = newGame('legacy:tts', 'ttspilihan');
 assert.equal(act(crossword, 'gm', 'start', {}, true), null);
 assert.equal(act(game, 'gm', 'coop:assign', { teams: [['a', 'b'], ['c', 'd']] }, true), null);
 game.phase = 'open';
 game.round = 1;
 game.coop.crossword = crossword;
 const answer = ttsPilihanEntries[0];
 assert.equal(act(game, 'a', 'coop:crossword', { id: answer.id, answer: answer.answer }), null);
 const view = gameView(game, 'b', false).coop;
 assert.deepEqual(view.crossword.crosswordSolved, [answer.id]);
 assert.equal(view.wordSearch, undefined);
 assert.equal(act(game, 'gm', 'reset', {}, true), null);
 assert.equal(act(game, 'gm', 'coop:assign', { teams: [['a', 'b'], ['c', 'd']] }, true), null);
 assert.equal(act(game, 'gm', 'start', {}, true), null);
 assert.equal(game.round, 2);
 assert.equal(game.coop.wordSearch.clues.length, 10);
 assert.equal(game.coop.crossword, undefined);
});

test('Cari Kata keeps the same board and clues across new rounds', () => {
 const game = newGame('fixed-board', 'cooprooms');
 const teams = [['a', 'b'], ['c', 'd']];
 assert.equal(act(game, 'gm', 'coop:assign', { teams }, true), null);
 assert.equal(act(game, 'gm', 'start', {}, true), null);
 const first = game.coop.wordSearch;
 assert.equal(first.size, 13);
 assert.equal(first.letters.length, 169);
 for (const { start, end, word } of first.solutions) {
  const path = wordSearchPath(first.size, start, end);
  assert.equal(path.map(cell => first.letters[cell]).join(''), word);
 }
 assert.equal(find(game, 'a', first.solutions[0]), null);
 assert.equal(first.found.length, 1);
 assert.equal(act(game, 'gm', 'reset', {}, true), null);
 assert.equal(act(game, 'gm', 'coop:assign', { teams }, true), null);
 assert.equal(act(game, 'gm', 'start', {}, true), null);
 const second = game.coop.wordSearch;
 assert.deepEqual(second.letters, first.letters);
 assert.deepEqual(second.clues, first.clues);
 assert.deepEqual(second.solutions, first.solutions);
 assert.deepEqual(second.found, []);
});
