import EnvironmentWorkspace from '@/components/admin/environments/EnvironmentWorkspace';
/** Uses the same template-derived configurator as the global admin page. */
export default function CourseCodingEnvironmentSection({courseId}:{courseId:string}){
 return <EnvironmentWorkspace courseId={courseId}/>;
}
