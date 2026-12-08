export type EnrollmentResult = {
  type?: "academic" | "learning_path";
  course_id?: string;
  learning_path_id?: string;
};

export function enrollmentDestination(result: EnrollmentResult): string {
  if (result.type === "learning_path") {
    if (!result.learning_path_id) throw new Error("Learning path enrollment could not be confirmed.");
    return `/student/pathway-diagnostics?path=${encodeURIComponent(result.learning_path_id)}`;
  }
  if (!result.course_id) throw new Error("Course enrollment could not be confirmed.");
  return `/student/diagnostic?course=${encodeURIComponent(result.course_id)}`;
}