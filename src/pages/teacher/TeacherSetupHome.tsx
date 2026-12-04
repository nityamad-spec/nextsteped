import { useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import CourseSetup from "./CourseSetup";
import LearningPathSetupHome from "@/components/teacher/LearningPathSetupHome";

export default function TeacherSetupHome() {
  const [params, setParams] = useSearchParams();
  return <Tabs value={params.get("tab") === "learning-paths" ? "learning-paths" : "courses"} onValueChange={value => setParams({ tab: value })}>
    <TabsList className="ml-6 mt-6"><TabsTrigger value="courses">Courses</TabsTrigger><TabsTrigger value="learning-paths">Learning Paths</TabsTrigger></TabsList>
    <TabsContent value="courses"><CourseSetup /></TabsContent>
    <TabsContent value="learning-paths" className="p-6 md:p-8"><LearningPathSetupHome /></TabsContent>
  </Tabs>;
}