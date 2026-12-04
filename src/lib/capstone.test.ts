import { describe, expect, it } from 'vitest';
import { capstoneStepStatus, validateCapstone } from './capstone';
describe('Capstone approval rules', () => {
 it('blocks assignments that lost approval', () => { expect(validateCapstone('Project','Description',[],'draft',['internal:judge0'],[])).toBe('Remove unavailable coding environments before saving.'); });
 it('requires published rubric weights totaling 100', () => { expect(validateCapstone('Project','Description',[{title:'Quality',description:'Correctness',weight:80}],'published',[],[])).toBe('Grading weights must total 100%.'); });
 it('allows a complete grading rubric', () => { expect(validateCapstone('Project','Description',[{title:'Quality',description:'Correctness',weight:100}],'published',[],[])).toBeNull(); });
 it('allows a draft without a rubric', () => { expect(validateCapstone('Project','Description',[],'draft',[],[])).toBeNull(); });
 it('marks the optional step complete after any project is saved', () => { expect(capstoneStepStatus(1,false)).toBe('Complete'); expect(capstoneStepStatus(0,true)).toBe('In Progress'); expect(capstoneStepStatus(0,false)).toBe('Not Started'); });
});
