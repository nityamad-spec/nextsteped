import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({updates:[] as {table:string;value:Record<string,unknown>}[]}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
 const data=table==='courses'?[{id:'course-1',name:'Test course',course_code:'TEST',internal_coding_environments_enabled:true,external_coding_environments_enabled:false}]:table==='global_environment_templates'?[{id:'t1',title:'Judge0',category:'internal',is_active:true}]:table==='configured_environments'?[{id:'e1',template_id:'t1',course_id:'course-1',custom_title:'Python',is_enabled:true,position:1}]:[];
 const query={order:()=>query,then:(resolve:(result:{data:typeof data;error:null})=>unknown)=>Promise.resolve({data,error:null}).then(resolve)};
 return {select:()=>query,update:(value:Record<string,unknown>)=>({eq:async()=>{state.updates.push({table,value});return {error:null};}})};
}}}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
import CourseCodingEnvironmentSection from './CourseCodingEnvironmentSection';
const mount=()=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><CourseCodingEnvironmentSection courseId="course-1"/></QueryClientProvider>);
beforeEach(()=>{state.updates=[];});afterEach(cleanup);
describe('Template-derived course controls',()=>{
 it('disables the internal master switch without modifying configured instances',async()=>{
 mount();fireEvent.click(await screen.findByRole('switch',{name:'Turn internal coding environment on or off'}));await waitFor(()=>expect(state.updates).toEqual([{table:'courses',value:{internal_coding_environments_enabled:false}}]));
 });
 it('uses an independent external master switch',async()=>{
 mount();fireEvent.click(await screen.findByRole('switch',{name:'Turn external coding environment on or off'}));await waitFor(()=>expect(state.updates).toEqual([{table:'courses',value:{external_coding_environments_enabled:true}}]));
 });
 it('toggles one configured instance without changing master switches',async()=>{
 mount();fireEvent.click(await screen.findByRole('switch',{name:'Enable Python'}));await waitFor(()=>expect(state.updates).toEqual([{table:'configured_environments',value:{is_enabled:false}}]));
 });
});
