import { describe, expect, it } from 'vitest';
import { approvedCapstoneEnvironments, capstoneStepStatus, validateCapstone } from './capstone';
const external = [{id:'a',title:'App lab',is_enabled:true},{id:'b',title:'Disabled lab',is_enabled:false}];
describe('Capstone approval rules', () => {
 it('supports both approved internal environments and multiple external choices', () => {
 expect(approvedCapstoneEnvironments(true,['judge0','serverless_gpu'],true,[...external,{id:'c',title:'ML lab',is_enabled:true}]).map(e=>e.key)).toEqual(['internal:judge0','internal:serverless_gpu','external:a','external:c']);
 });
 it('excludes switched off internal environments', () => { expect(approvedCapstoneEnvironments(false,['judge0'],true,external).map(e=>e.key)).toEqual(['external:a']); });
 it('excludes switched off external environments', () => { expect(approvedCapstoneEnvironments(true,['judge0'],false,external).map(e=>e.key)).toEqual(['internal:judge0']); });
 it('blocks assignments that lost approval', () => { expect(validateCapstone('Project','Description',[],'draft',['internal:judge0'],[])).toBe('Remove unavailable coding environments before saving.'); });
 it('requires published rubric weights totaling 100', () => { expect(validateCapstone('Project','Description',[{title:'Quality',description:'Correctness',weight:80}],'published',[],[])).toBe('Grading weights must total 100%.'); });
 it('allows a complete grading rubric', () => { expect(validateCapstone('Project','Description',[{title:'Quality',description:'Correctness',weight:100}],'published',[],[])).toBeNull(); });
 it('allows a draft without a rubric', () => { expect(validateCapstone('Project','Description',[],'draft',[],[])).toBeNull(); });
 it('marks the optional step complete after any project is saved', () => { expect(capstoneStepStatus(1,false)).toBe('Complete'); expect(capstoneStepStatus(0,true)).toBe('In Progress'); expect(capstoneStepStatus(0,false)).toBe('Not Started'); });
});
