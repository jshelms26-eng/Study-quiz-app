const test=require('node:test'),assert=require('node:assert/strict');
const {questions,cards}=require('../generation-quality.js');
const valid={question:'Why does the pressure rise at constant volume as temperature rises?',options:['Faster molecular collisions','Less mass','Lower kinetic energy','No collisions'],answer:'Faster molecular collisions',explanation:'Heating increases molecular kinetic energy, so molecules strike the walls more frequently and harder.',topic:'Gas laws'};
test('valid conceptual question survives; malformed, duplicated and unexplained items fail closed',()=>{
  const bad=[{...valid,question:'Bad choices',options:['Faster molecular collisions','less mass','LESS MASS','No collisions']},{...valid,question:'Bad explanation',explanation:valid.answer},{...valid,question:'Bad answer',answer:'unlisted'},{...valid,question:'Missing explanation',explanation:null},{...valid,question:'Wrong type',options:['True','False'],answer:'True'},{...valid,question:valid.question.toUpperCase()}];
  assert.deepEqual(questions([valid,...bad],10,'Multiple Choice'),[valid]);
  assert.equal(questions([valid],5,'True / False').length,0);
  const tf={question:'At fixed volume, heating an ideal gas increases pressure.',options:['True','False'],answer:'True',explanation:'Pressure is proportional to absolute temperature at fixed volume.'};
  assert.deepEqual(questions([valid,tf],5,'Mixed'),[valid,tf]);
});
test('flashcards reject repeats and trivial self answers; retain valid explanatory cards',()=>{
  const c={front:'Why does a higher temperature raise pressure at constant volume?',back:'Molecules move faster and collide with the walls harder and more often.'};
  assert.deepEqual(cards([c,{...c,front:c.front.toUpperCase()},{front:'ATP',back:'ATP'},null],10),[c]);
});

test('math signs, chemical capitalization and symbols are not treated as duplicates',()=>{
 const algebra={question:'What is the negative square root of 4?',options:['−2','2','4','−4'],answer:'−2',explanation:'The negative root is the opposite of positive two.'};
 const chemistry={question:'Which formula represents carbon monoxide?',options:['Co','CO','CO₂','C'],answer:'CO',explanation:'Carbon monoxide contains one carbon atom and one oxygen atom.'};
 assert.deepEqual(questions([algebra,chemistry],5,'Multiple Choice'),[algebra,chemistry]);
});
