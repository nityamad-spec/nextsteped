import { describe, expect, it } from 'vitest';
import { codingScore, objectiveScore, shortAnswerScore, voiceScore, screeningQuestionScore, screeningQuestionWeight, screeningSectionScore, type ScreeningQuestionInput } from './screening-scoring';
describe('screening scoring', () => {
  it('grades both objective formats by immutable option ID, not display letters', () => {
    expect(objectiveScore('opt_2', 'opt_2')).toBe(100);
    expect(objectiveScore('B', 'opt_2')).toBe(0);
    expect(objectiveScore(null, null)).toBe(0);
  });
  it('normalizes written answer case and whitespace, with zero for missing answers', () => {
    expect(shortAnswerScore('  A\n VARIABLE ', 'a variable')).toBe(100);
    expect(shortAnswerScore('storage', 'a variable')).toBe(0);
    expect(shortAnswerScore('', '')).toBe(0);
  });
  it('uses points across sample and private coding tests', () => {
    expect(codingScore([{id:'sample',points:1,verdict:'passed'},{id:'private',points:3,verdict:'wrong_answer'}])).toBe(25);
  });
  it('reuses Delivery 20 Language 20 Structure 25 Substance 35 on the 1–4 scale', () => {
    expect(voiceScore({delivery:1,language:2,structure:3,substance:4})).toBeCloseTo(68.75);
    expect(voiceScore({delivery:4,language:4,structure:4,substance:4})).toBe(100);
    expect(()=>voiceScore({delivery:0,language:1,structure:1,substance:1})).toThrow();
  });
  const bench: Omit<ScreeningQuestionInput,'accuracy'|'timeSpentSeconds'>[] = [
    {format:'mcq',difficultyEstimate:0.4,bloomLevel:2,expectedTimeSeconds:45},
    {format:'mcq',difficultyEstimate:0.6,bloomLevel:3,expectedTimeSeconds:45},
    {format:'short_answer',difficultyEstimate:0.8,bloomLevel:3,expectedTimeSeconds:120},
    {format:'coding',difficultyEstimate:0.9,bloomLevel:4,expectedTimeSeconds:300},
  ];
  const section=(answers:[number,number|null][])=>screeningSectionScore(bench.map((q,i)=>screeningQuestionScore({...q,accuracy:answers[i][0],timeSpentSeconds:answers[i][1]})));
  it('weights questions by difficulty times the Bloom band', () => {
    expect(bench.map(q=>screeningQuestionWeight(q.difficultyEstimate,q.bloomLevel))).toEqual([0.4,expect.closeTo(0.9),expect.closeTo(1.2),expect.closeTo(1.35)]);
    expect(screeningQuestionWeight(0.02,6)).toBeCloseTo(0.2);
    expect(screeningQuestionWeight(5,1)).toBe(1);
  });
  it('scores the agreed sample candidates with per-question pacing', () => {
    expect(section([[100,25],[100,32],[100,75],[80,180]])).toBeCloseTo(94.39,2);
    expect(section([[100,40],[100,50],[100,260],[100,680]])).toBeCloseTo(98.01,2);
    expect(section([[100,15],[0,8],[100,12],[0,10]])).toBeCloseTo(40,2);
  });
  it('never raises a wrong answer, never exceeds 100 and stays within 5 points', () => {
    expect(screeningQuestionScore({...bench[0],accuracy:0,timeSpentSeconds:25})).toMatchObject({paceAdjustment:0,score:0});
    expect(screeningQuestionScore({...bench[0],accuracy:100,timeSpentSeconds:5}).score).toBe(100);
    expect(screeningQuestionScore({...bench[3],accuracy:50,timeSpentSeconds:5})).toMatchObject({paceAdjustment:-5,score:45});
    expect(screeningQuestionScore({...bench[3],accuracy:50,timeSpentSeconds:601})).toMatchObject({paceAdjustment:-3,score:47});
  });
  it('leaves voice answers and answers without a recorded time unpaced', () => {
    expect(screeningQuestionScore({format:'voice',accuracy:68.75,difficultyEstimate:0.7,bloomLevel:3,expectedTimeSeconds:180,timeSpentSeconds:5})).toMatchObject({paceAdjustment:0,score:68.75});
    expect(screeningQuestionScore({...bench[1],accuracy:100,timeSpentSeconds:null})).toMatchObject({paceAdjustment:0,score:100});
  });
  it('matches the plain average when every question keeps the default calibration', () => {
    expect(screeningSectionScore([{score:100,weight:0.7},{score:0,weight:0.7},{score:50,weight:0.7}])).toBeCloseTo(50);
    expect(screeningSectionScore([])).toBeNull();
  });
});