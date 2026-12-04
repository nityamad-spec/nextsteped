import {describe,it,expect} from 'vitest';
import {externalTemplateAvailable,parseConfig,optionalPositiveInteger} from './environmentConfig';
describe('Template-derived environment rules',()=>{
 const existing=[{id:'e1',template_id:'t1',scopeKey:'course:c1'}];
 it('allows only one external environment per template per scope, including disabled configurations',()=>{expect(externalTemplateAvailable('external','t1','course:c1',existing)).toBe(false);});
 it('allows the same external template in another module',()=>{expect(externalTemplateAvailable('external','t1','module:m1',existing)).toBe(true);});
 it('allows multiple internal instances of the same template',()=>{expect(externalTemplateAvailable('internal','t1','course:c1',existing)).toBe(true);});
 it('allows editing the existing external instance',()=>{expect(externalTemplateAvailable('external','t1','course:c1',existing,'e1')).toBe(true);});
 it('keeps placeholder configuration empty',()=>{expect(parseConfig('')).toBeNull();});
 it('rejects embedded credentials including nested headers',()=>{expect(()=>parseConfig('{"headers":{"Authorization":"credential"}}')).toThrow();});
 it('permits secret references for generic integrations',()=>{expect(parseConfig('{"provider":"custom","secret_ref":"SERVICE_KEY"}')).toEqual({provider:'custom',secret_ref:'SERVICE_KEY'});});
 it('validates optional execution timeout without a default',()=>{expect(optionalPositiveInteger('')).toBeNull();expect(optionalPositiveInteger('3600')).toBe(3600);expect(()=>optionalPositiveInteger('-1')).toThrow();});
 it('validates idle shutdown and port boundaries',()=>{expect(optionalPositiveInteger('15')).toBe(15);expect(optionalPositiveInteger('65535',65535)).toBe(65535);expect(()=>optionalPositiveInteger('65536',65535)).toThrow();});
});
