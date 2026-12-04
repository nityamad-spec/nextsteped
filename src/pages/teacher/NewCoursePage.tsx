import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Loader2, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/contexts/AppContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { useTeacherNavPermissions } from "@/hooks/useTeacherNavPermissions";
import { buildLearningPathRequest, orderedPathSteps, REQUESTABLE_PATH_TRACKS } from "@/lib/learningPaths";

import { toast } from "sonner";

const availableYears = ["2027", "2028", "2029", "2030", "2031"];

/**
 * Course creation/configuration page.
 *
 * Entry points:
 *   1. First-time login of an approved teacher (no courses yet) — auto-routed
 *      here from /teacher.
 *   2. Existing teacher clicks "Add New Course" from the sidebar switcher.
 *
 * On submit: inserts a row in `courses`, sets it as the active course in
 * AppContext + localStorage, then sends the user to /teacher/setup.
 */
const NewCoursePage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { setCurrentCourse } = useApp();
  const paths = useLearningPaths();
  const client = useQueryClient();
  const permissions = useTeacherNavPermissions();

  // If this is the *first* course (no courses exist yet), allow navigation
  // back to landing only via Sign Out — otherwise show "Cancel" back to
  // the dashboard.
  const isFirstCourse = searchParams.get("first") === "1";

  const [courseName, setCourseName] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [term, setTerm] = useState("");
  const [courseType, setCourseType] = useState<"academic" | "learning_path" | "">("");
  const [requestedTypeId, setRequestedTypeId] = useState("");
  const [pathDescription, setPathDescription] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [learningObjective, setLearningObjective] = useState("");
  const [saving, setSaving] = useState(false);

  // If the user *does* already have at least one course and they hit this
  // page directly without `?first=1`, that's fine — it's "Add New Course".
  // We only redirect if they truly have no business being here (no auth).
  useEffect(() => {
    if (!authLoading && !user) navigate("/", { replace: true });
  }, [authLoading, user, navigate]);

  const isPath = courseType === "learning_path";
  const allowed = permissions.ready && (isPath ? permissions.canCreateLearningPaths : permissions.canCreateCourses || isFirstCourse);
  const selectedType = paths.data?.types.find(type => type.id === requestedTypeId && type.is_active && REQUESTABLE_PATH_TRACKS.some(code => code === type.code));
  const isValid = allowed && (isPath ? Boolean(courseName.trim() && selectedType) : Boolean(
    courseName.trim() &&
    courseCode.trim() &&
    term &&
    courseType &&
    graduationYear &&
    learningObjective.trim()));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || saving || !user) return;
    setSaving(true);

    try {
      if (isPath) {
        const payload = buildLearningPathRequest(courseName, pathDescription, requestedTypeId, user.id, paths.data?.types ?? []);
        const { error } = await supabase.from("learning_paths").insert(payload).select("id").single();
        if (error) throw error;
        await client.invalidateQueries({ queryKey: ["learning-paths"] });
        toast.success(`Request for "${payload.name}" sent to admin`);
        navigate("/teacher/learning-paths", { replace: true });
        return;
      }
      const { data, error } = await supabase
        .from("courses")
        .insert({
          teacher_id: user.id,
          name: courseName.trim(),
          course_code: courseCode.trim(),
          term,
          course_type: "academic",
          graduation_year: [graduationYear],
          objectives: learningObjective.split("\n").filter(Boolean),
        })
        .select("id, name, enrollment_code")
        .single();

      if (error || !data) {
        toast.error(`Failed to create course: ${error?.message ?? "Unknown error"}`);
        setSaving(false);
        return;
      }

      localStorage.setItem("currentCourseId", data.id);
      setCurrentCourse({
        id: data.id,
        name: data.name,
        term: (term as any) || "First Semester",
        objectives: learningObjective.split("\n").filter(Boolean),
        enrollmentCode: data.enrollment_code,
        sections: [],
        syllabusUploaded: false,
        materialsUploaded: false,
        published: false,
        startDate: "",
        endDate: "",
      });

      toast.success(`Request for "${data.name}" sent to admin`);
      navigate("/teacher/setup", { replace: true });
    } catch (err: any) {
      toast.error(`Something went wrong: ${err?.message ?? "Unknown error"}`);
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-12">
      <div className="mx-auto w-full max-w-2xl">
        {!isFirstCourse && (
          <Button variant="ghost"
            onClick={() => navigate("/teacher/courses/dashboard")}
            className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </Button>
        )}

        <div className="mb-8 text-center">
          <h1 className="font-heading text-3xl font-bold tracking-tight">
            {isFirstCourse ? "Create your first course or learning path" : "Add a course or learning path"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Pending admin approval
          </p>
        </div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>{isPath ? "Learning Path Details" : "Course Details"}</CardTitle>
                  <CardDescription>{isPath ? "Standalone learning path request" : "Academic course request"}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="creation-type">Course Type</Label>
                  <Select value={courseType} onValueChange={value => { if (value === "academic" || value === "learning_path") setCourseType(value); }}>
                    <SelectTrigger id="creation-type"><SelectValue placeholder="Select course type" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="academic" disabled={!permissions.ready || (!permissions.canCreateCourses && !isFirstCourse)}>Academic Course</SelectItem>
                      <SelectItem value="learning_path" disabled={!permissions.ready || !permissions.canCreateLearningPaths}>Learning Path</SelectItem>
                    </SelectContent>
                  </Select>
                  {permissions.ready && !permissions.canCreateLearningPaths && <p className="text-xs text-muted-foreground">Learning path creation permission has not been granted by admin.</p>}
                </div>
                {isPath && <div className="space-y-2">
                  <Label htmlFor="requested-track">Learning Path Track</Label>
                  <Select value={requestedTypeId} onValueChange={setRequestedTypeId}>
                    <SelectTrigger id="requested-track"><SelectValue placeholder="Select requested track" /></SelectTrigger>
                    <SelectContent>{paths.data?.types.filter(type => type.is_active && REQUESTABLE_PATH_TRACKS.some(code => code === type.code)).map(type => <SelectItem key={type.id} value={type.id}>{type.code === "employment" ? "Employment Pathway" : type.code === "research" ? "Research Track" : "Academic Specialization"}</SelectItem>)}</SelectContent>
                  </Select>
                  {paths.isLoading && <p className="text-sm text-muted-foreground">Loading tracks…</p>}
                  {paths.isError && <div role="alert"><p>Could not load learning path tracks.</p><Button type="button" variant="outline" onClick={() => void paths.refetch()}>Retry</Button></div>}
                  {paths.data && !paths.data.types.some(type => type.is_active && REQUESTABLE_PATH_TRACKS.some(code => code === type.code)) && <p role="alert">No active tracks are available.</p>}
                </div>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="course-name">{isPath ? "Path Name" : "Course Name"}</Label>
                    <Input
                      id="course-name"
                      placeholder="e.g. Intro to Python"
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      autoFocus
                    />
                  </div>
                  {!isPath && <div className="space-y-2">
                    <Label htmlFor="course-code">Course Code</Label>
                    <Input
                      id="course-code"
                      placeholder="e.g. PY101"
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value)}
                    />
                  </div>}
                </div>

                {!isPath && <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Semester</Label>
                    <Select value={term} onValueChange={setTerm}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select semester" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="First Semester">First Semester</SelectItem>
                        <SelectItem value="Second Semester">Second Semester</SelectItem>
                        <SelectItem value="Summer Semester">Summer Semester</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Student Graduation Year</Label>
                    <Select value={graduationYear} onValueChange={setGraduationYear}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select year" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableYears.map((y) => (
                          <SelectItem key={y} value={y}>
                            {y}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>}



                {isPath ? <div className="space-y-2"><Label htmlFor="path-description">Description (optional)</Label><Textarea id="path-description" value={pathDescription} onChange={event => setPathDescription(event.target.value)} /></div> : <div className="space-y-2">
                  <Label htmlFor="objectives">Learning Objectives</Label>
                  <Textarea
                    id="objectives"
                    className="min-h-[100px]"
                    placeholder="What should students be able to do by the end of the course?"
                    value={learningObjective}
                    onChange={(e) => setLearningObjective(e.target.value)}
                  />
                </div>}

                {isPath && selectedType && <section className="space-y-2 border-y py-4"><h2 className="font-semibold">{selectedType.name} · Setup steps</h2><ol className="space-y-2">{orderedPathSteps(paths.data?.steps ?? [], selectedType.id).map((step, index) => <li key={step.id} className="flex gap-3 text-sm"><span className="text-primary">{index + 1}.</span><span>{step.display_name}</span></li>)}</ol></section>}

                <div className="flex flex-col items-end gap-2 pt-2">
                  <Button type="submit" disabled={!isValid || saving} size="lg" className="gap-2">
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                      </>
                    ) : (
                      <>
                        Send request to admin <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                  {!isValid && !saving && (
                    <p className="text-xs text-muted-foreground">Fill in all fields to continue.</p>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
};

export default NewCoursePage;
