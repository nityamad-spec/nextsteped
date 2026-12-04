import { useTeacherPathSelection } from "@/hooks/useTeacherPathSelection";
import CourseSetup from "./CourseSetup";
import LearningPathSetupHome from "@/components/teacher/LearningPathSetupHome";

export default function TeacherSetupHome() {
  const { pathMode } = useTeacherPathSelection();
  return pathMode
    ? <div className="p-6 md:p-8"><LearningPathSetupHome /></div>
    : <CourseSetup />;
}