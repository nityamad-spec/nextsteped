import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ projects: [] as Record<string,unknown>[], bindings: [] as Record<string,unknown>[], rpc:vi.fn(), mark:vi.fn(), type:'employment', internal:true }));
const teacherUser = vi.hoisted(() => ({ id: 'teacher' }));
vi.mock('react-router-dom',()=>({useNavigate:()=>vi.fn()}));
vi.mock('@/hooks/useTeacherCourseId',()=>({useTeacherCourseId:()=> 'test-course'}));
vi.mock('@/hooks/useCourseType',()=>({useCourseType:()=>({ready:true,isEmployment:mock.type==='employment'})}));
vi.mock('@/contexts/AuthContext',()=>({useAuth:()=>({user:teacherUser})}));
vi.mock('@/components/teacher/CourseApprovalGate',()=>({default:({children}:{children:React.ReactNode})=>children}));
vi.mock('@/lib/setupProgress',()=>({markStepOpened:vi.fn(),markStepCompleted:mock.mark}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc,from:(table:string)=>{
 const result=()=>({data:table==='course_capstone_projects'?mock.projects:table==='course_capstone_configured_environments'?mock.bindings:[],error:null});
 const chain:any={select:()=>chain,eq:()=>chain,order:()=>chain,maybeSingle:()=>Promise.resolve(result()),single:()=>Promise.resolve(result()),then:(resolve:any)=>Promise.resolve(result()).then(resolve)};return chain;
}}}));
import CapstoneProjects from './CapstoneProjects';
function mount(){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><CapstoneProjects/></QueryClientProvider>);}
async function fill(){const add=await screen.findByRole('button',{name:'Add project'});await waitFor(()=>expect(add).toBeEnabled());fireEvent.click(add);fireEvent.change(await screen.findByLabelText('Project title *'),{target:{value:'Build an API'}});fireEvent.change(screen.getByLabelText('Project description / problem statement *'),{target:{value:'Create a tested API with authentication.'}});}
beforeEach(()=>{mock.projects=[];mock.bindings=[];mock.type='employment';mock.internal=true;mock.mark.mockReset();mock.rpc.mockReset();mock.rpc.mockImplementation(async(name)=>name==='configured_environment_choices'?{data:[{id:'int-1',title:'Judge0',category:'internal'},{id:'int-2',title:'Serverless GPU',category:'internal'},{id:'ext-1',title:'App lab',category:'external'}],error:null}:{data:null,error:null});});
describe('Professor capstone saves',()=>{
 it('saves multiple approved environments atomically and reads the project back',async()=>{
  mock.rpc.mockImplementation(async(_name,args)=>{if(_name==='configured_environment_choices')return {data:[{id:'int-1',title:'Judge0',category:'internal'},{id:'int-2',title:'Serverless GPU',category:'internal'},{id:'ext-1',title:'App lab',category:'external'}],error:null};mock.projects=[{id:'project-1',...args._project,course_id:'test-course',created_at:'2026-12-03',estimated_hours:null}];return {data:'project-1',error:null};});
  mount();await fill();fireEvent.click(screen.getByRole('checkbox',{name:'Judge0'}));fireEvent.click(screen.getByRole('checkbox',{name:'Serverless GPU'}));fireEvent.click(screen.getByRole('checkbox',{name:'App lab'}));fireEvent.click(screen.getByRole('button',{name:'Save project'}));
  await screen.findByRole('heading',{name:'Build an API'});
  expect(mock.rpc).toHaveBeenCalledWith('save_configured_capstone',expect.objectContaining({_course_id:'test-course',_project_id:null,_environments:['int-1','int-2','ext-1']}));expect(mock.mark).toHaveBeenCalledWith('teacher','capstone-projects','test-course');
 });
 it('edits the existing project instead of creating another',async()=>{
  mock.projects=[{id:'existing',title:'Original',description:'Description',summary:null,status:'draft',difficulty:null,estimated_hours:null,rubric:[],deliverables:[],starter_repository_url:null}];mock.rpc.mockImplementation(async(name)=>name==='configured_environment_choices'?{data:[],error:null}:{data:'existing',error:null});mount();fireEvent.click(await screen.findByRole('button',{name:'Edit'}));fireEvent.change(screen.getByLabelText('Project title *'),{target:{value:'Updated project'}});fireEvent.click(screen.getByRole('button',{name:'Save project'}));await waitFor(()=>expect(mock.rpc).toHaveBeenCalledWith('save_configured_capstone',expect.objectContaining({_project_id:'existing',_project:expect.objectContaining({title:'Updated project'})})));
 });
 it('keeps unsaved work when the server rejects a revoked environment',async()=>{
  mock.rpc.mockImplementation(async(name)=>name==='configured_environment_choices'?{data:[],error:null}:{error:{message:'Environment is not currently approved for this course'}});mount();await fill();fireEvent.click(screen.getByRole('button',{name:'Save project'}));await screen.findByRole('alert');expect(screen.getByLabelText('Project title *')).toHaveValue('Build an API');expect(mock.mark).not.toHaveBeenCalled();
 });
 it('does not offer capstone creation for academic courses',()=>{mock.type='academic';mount();expect(screen.queryByRole('button',{name:'Add project'})).not.toBeInTheDocument();});
});
