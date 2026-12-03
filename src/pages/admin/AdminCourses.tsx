import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { BookOpen, MoreHorizontal, ArrowRightLeft, Check, ChevronsUpDown, Trash2, Download, Loader2 } from "lucide-react";
import { exportCourseToExcel } from "@/lib/exportCourseToExcel";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import CourseProfileDialog from "@/components/admin/CourseProfileDialog";
import CourseRequestsCard from "@/components/admin/CourseRequestsCard";
import LearningPathsPanel from "@/components/admin/LearningPathsPanel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useSearchParams } from "react-router-dom";


interface CourseRow {
  id: string;
  name: string;
  course_code: string | null;
  term: string;
  enrollment_code: string;
  enrollment_open: boolean;
  published: boolean;
  coding_access_status: string;
  course_type: string;
  created_at: string;
  teacher_id: string;
  teacher_name: string;
  teacher_email: string | null;
  student_count: number;
}

interface TeacherOption {
  id: string;
  name: string;
  email: string | null;
}

const AdminCourses = () => {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [universities, setUniversities] = useState<{ id: string; name: string }[]>([]);
  const [courseUniversities, setCourseUniversities] = useState<Record<string, Set<string>>>({});
  const [selectedUniversityIds, setSelectedUniversityIds] = useState<string[]>([]);
  const [uniFilterOpen, setUniFilterOpen] = useState(false);

  // Transfer dialog state
  const [transferCourse, setTransferCourse] = useState<CourseRow | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");
  const [keepAsCollaborator, setKeepAsCollaborator] = useState(true);
  const [comboOpen, setComboOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [impact, setImpact] = useState<{
    enrollments: number;
    collaborators: number;
    assessments: number;
    weeks: number;
  } | null>(null);

  // Delete dialog state
  const [deleteCourse, setDeleteCourse] = useState<CourseRow | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteImpact, setDeleteImpact] = useState<typeof impact>(null);

  // Profile dialog state
  const [profileCourse, setProfileCourse] = useState<CourseRow | null>(null);

  const [exportingId, setExportingId] = useState<string | null>(null);

  const selectedUniversities = useMemo(
    () => universities.filter((u) => selectedUniversityIds.includes(u.id)),
    [universities, selectedUniversityIds],
  );
  const filterSummary =
    selectedUniversities.length === 0
      ? "All universities"
      : selectedUniversities.length === 1
      ? selectedUniversities[0].name
      : `${selectedUniversities.length} universities`;

  const handleExportCourse = async (c: CourseRow) => {
    setExportingId(c.id);
    try {
      await exportCourseToExcel(
        {
          id: c.id,
          name: c.name,
          course_code: c.course_code,
          term: c.term,
          enrollment_code: c.enrollment_code,
          enrollment_open: c.enrollment_open,
          published: c.published,
          created_at: c.created_at,
          teacher_name: c.teacher_name,
          teacher_email: c.teacher_email,
        },
        selectedUniversities.length > 0
          ? {
              universityIds: selectedUniversities.map((u) => u.id),
              universityNames: selectedUniversities.map((u) => u.name),
            }
          : undefined,
      );
      toast.success(
        selectedUniversities.length > 0
          ? `Exported "${c.name}" for ${filterSummary}`
          : `Exported "${c.name}"`,
      );
    } catch (e: any) {
      toast.error(e?.message || "Export failed");
    } finally {
      setExportingId(null);
    }
  };




  const loadCourses = async () => {
    const { data: coursesData } = await supabase
      .from("courses")
      .select("id, name, course_code, term, enrollment_code, enrollment_open, published, coding_access_status, course_type, created_at, teacher_id");

    if (!coursesData) {
      setLoading(false);
      return;
    }

    const teacherIds = [...new Set(coursesData.map((c) => c.teacher_id))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, email")
      .in("id", teacherIds);

    const { data: enrollments } = await supabase.from("enrollments").select("course_id, student_id");

    const studentIds = [...new Set((enrollments || []).map((e) => e.student_id))];
    const { data: studentProfiles } = studentIds.length
      ? await supabase.from("profiles").select("id, university_id").in("id", studentIds)
      : { data: [] as { id: string; university_id: string | null }[] };
    const studentUniMap = new Map(
      (studentProfiles || []).map((p) => [p.id, (p as any).university_id as string | null]),
    );

    const profileMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
    const countMap: Record<string, number> = {};
    const uniMap: Record<string, Set<string>> = {};
    (enrollments || []).forEach((e) => {
      countMap[e.course_id] = (countMap[e.course_id] || 0) + 1;
      const uni = studentUniMap.get(e.student_id);
      if (uni) {
        if (!uniMap[e.course_id]) uniMap[e.course_id] = new Set();
        uniMap[e.course_id].add(uni);
      }
    });
    setCourseUniversities(uniMap);

    setCourses(
      coursesData.map((c) => ({
        id: c.id,
        name: c.name,
        course_code: c.course_code,
        term: c.term,
        enrollment_code: c.enrollment_code,
        enrollment_open: c.enrollment_open,
        published: c.published,
        coding_access_status: c.coding_access_status ?? "none",
        course_type: c.course_type ?? "academic",
        created_at: c.created_at,
        teacher_id: c.teacher_id,
        teacher_name: profileMap[c.teacher_id]?.name || "Unknown",
        teacher_email: profileMap[c.teacher_id]?.email || null,
        student_count: countMap[c.id] || 0,
      }))
    );
    setLoading(false);
  };

  const loadUniversities = async () => {
    const { data } = await supabase.from("universities").select("id, name").order("name");
    setUniversities((data || []) as { id: string; name: string }[]);
  };


  const loadTeachers = async () => {
    const { data } = await supabase
      .from("profiles")
      .select("id, name, email")
      .eq("role", "teacher")
      .order("name");
    setTeachers((data || []) as TeacherOption[]);
  };

  useEffect(() => {
    loadCourses();
    loadTeachers();
    loadUniversities();
  }, []);

  const visibleCourses = useMemo(() => {
    if (selectedUniversityIds.length === 0) return courses;
    return courses.filter((c) => {
      const set = courseUniversities[c.id];
      if (!set) return false;
      return selectedUniversityIds.some((uid) => set.has(uid));
    });
  }, [courses, courseUniversities, selectedUniversityIds]);


  const openTransfer = async (course: CourseRow) => {
    setTransferCourse(course);
    setSelectedTeacherId("");
    setKeepAsCollaborator(true);
    setImpact(null);

    // Load impact summary
    const [enr, ct, aq, wk] = await Promise.all([
      supabase.from("enrollments").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("course_teachers").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("assessment_questions").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("lesson_plan_weeks").select("id", { count: "exact", head: true }).eq("course_id", course.id),
    ]);
    setImpact({
      enrollments: enr.count || 0,
      collaborators: ct.count || 0,
      assessments: aq.count || 0,
      weeks: wk.count || 0,
    });
  };

  const eligibleTeachers = useMemo(
    () => teachers.filter((t) => t.id !== transferCourse?.teacher_id),
    [teachers, transferCourse]
  );

  const selectedTeacher = useMemo(
    () => eligibleTeachers.find((t) => t.id === selectedTeacherId) || null,
    [eligibleTeachers, selectedTeacherId]
  );

  const handleTransfer = async () => {
    if (!transferCourse || !selectedTeacherId) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke("transfer-course-ownership", {
        body: {
          course_id: transferCourse.id,
          new_teacher_id: selectedTeacherId,
          keep_previous_as_collaborator: keepAsCollaborator,
        },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);

      const newOwner = eligibleTeachers.find((t) => t.id === selectedTeacherId);
      setCourses((prev) =>
        prev.map((c) =>
          c.id === transferCourse.id
            ? {
                ...c,
                teacher_id: selectedTeacherId,
                teacher_name: newOwner?.name || c.teacher_name,
                teacher_email: newOwner?.email || c.teacher_email,
              }
            : c
        )
      );
      toast.success(`Ownership transferred to ${newOwner?.name ?? "new teacher"}`);
      setTransferCourse(null);
    } catch (e: any) {
      toast.error(e?.message || "Transfer failed");
    } finally {
      setSubmitting(false);
    }
  };

  const openDelete = async (course: CourseRow) => {
    setDeleteCourse(course);
    setDeleteConfirm("");
    setDeleteImpact(null);
    const [enr, ct, aq, wk] = await Promise.all([
      supabase.from("enrollments").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("course_teachers").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("assessment_questions").select("id", { count: "exact", head: true }).eq("course_id", course.id),
      supabase.from("lesson_plan_weeks").select("id", { count: "exact", head: true }).eq("course_id", course.id),
    ]);
    setDeleteImpact({
      enrollments: enr.count || 0,
      collaborators: ct.count || 0,
      assessments: aq.count || 0,
      weeks: wk.count || 0,
    });
  };

  const handleDelete = async () => {
    if (!deleteCourse) return;
    setDeleting(true);
    try {
      const { data, error } = await supabase.functions.invoke("delete-course", {
        body: { course_id: deleteCourse.id },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      setCourses((prev) => prev.filter((c) => c.id !== deleteCourse.id));
      toast.success(`Deleted "${deleteCourse.name}"`);
      setDeleteCourse(null);
      setDeleteConfirm("");
    } catch (e: any) {
      toast.error(e?.message || "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  if (loading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );

  return (
    <div className="space-y-6">
      <Tabs value={params.get("tab") === "learning-paths" ? "learning-paths" : "courses"} onValueChange={value => setParams({ tab: value })}>
      <TabsList><TabsTrigger value="courses">Courses</TabsTrigger><TabsTrigger value="learning-paths">Learning Paths</TabsTrigger></TabsList>
      <TabsContent value="learning-paths" className="pt-4"><LearningPathsPanel /></TabsContent>
      <TabsContent value="courses" className="space-y-6 pt-4">
      <div>
        <h2 className="text-3xl font-bold tracking-tight text-foreground">All Courses</h2>
        <p className="text-muted-foreground">Browse all courses on the platform</p>
      </div>

      <CourseRequestsCard onChanged={loadCourses} />

      <div className="flex flex-wrap items-center gap-2">
        <Label className="text-sm text-muted-foreground">Universities:</Label>
        <Popover open={uniFilterOpen} onOpenChange={setUniFilterOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-[280px] justify-between">
              <span className="truncate">{filterSummary}</span>
              <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[320px] p-0" align="start">
            <div className="flex items-center justify-between px-3 py-2 border-b">
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setSelectedUniversityIds(universities.map((u) => u.id))}
              >
                Select all
              </button>
              <button
                type="button"
                className="text-xs text-muted-foreground hover:underline disabled:opacity-40"
                onClick={() => setSelectedUniversityIds([])}
                disabled={selectedUniversityIds.length === 0}
              >
                Clear
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto py-1">
              {universities.map((u) => {
                const checked = selectedUniversityIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => {
                        setSelectedUniversityIds((prev) =>
                          v ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                        );
                      }}
                    />
                    <span className="truncate">{u.name}</span>
                  </label>
                );
              })}
              {universities.length === 0 && (
                <p className="px-3 py-4 text-xs text-muted-foreground text-center">No universities yet</p>
              )}
            </div>
          </PopoverContent>
        </Popover>
        {selectedUniversities.length > 0 && (
          <span className="text-xs text-muted-foreground">
            Exports will include only students from {filterSummary}.
          </span>
        )}
      </div>


      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5" />
            {visibleCourses.length} Courses
          </CardTitle>
        </CardHeader>
        <CardContent>
          {visibleCourses.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              {selectedUniversities.length > 0 ? "No courses with students from the selected universities" : "No courses created yet"}
            </p>

          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Course</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Professor</TableHead>
                  <TableHead>Term</TableHead>
                  <TableHead>Students</TableHead>
                  <TableHead>Enrollment Code</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[60px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleCourses.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => setProfileCourse(c)}
                  >
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="text-muted-foreground">{c.course_code || "—"}</TableCell>
                    <TableCell>{c.teacher_name}</TableCell>
                    <TableCell>{c.term}</TableCell>
                    <TableCell>{c.student_count}</TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded">{c.enrollment_code}</code>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={c.published ? "default" : "secondary"} className="text-[10px]">
                          {c.published ? "Published" : "Draft"}
                        </Badge>
                        {c.course_type === "employment" && (
                          <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                            Employment pathway
                          </Badge>
                        )}
                        <Badge variant={c.enrollment_open ? "outline" : "secondary"} className="text-[10px]">
                          {c.enrollment_open ? "Open" : "Closed"}
                        </Badge>
                        {c.coding_access_status === "pending" && (
                          <Badge variant="outline" className="text-[10px] border-warning/40 text-warning bg-warning/5">
                            Coding: pending
                          </Badge>
                        )}
                        {c.coding_access_status === "approved" && (
                          <Badge variant="outline" className="text-[10px] border-primary/40 text-primary bg-primary/5">
                            Coding
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                            <span className="sr-only">Actions</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleExportCourse(c)}
                            disabled={exportingId === c.id}
                          >
                            {exportingId === c.id ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="mr-2 h-4 w-4" />
                            )}
                            {exportingId === c.id ? "Exporting…" : "Export data"}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openTransfer(c)}>
                            <ArrowRightLeft className="mr-2 h-4 w-4" />
                            Transfer ownership
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => openDelete(c)}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete course
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}

              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!transferCourse} onOpenChange={(o) => !o && setTransferCourse(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Transfer course ownership</DialogTitle>
            <DialogDescription>
              Reassign this course to a different teacher. The new owner gains full edit access immediately.
            </DialogDescription>
          </DialogHeader>

          {transferCourse && (
            <div className="space-y-4">
              <div className="rounded-md border p-3 text-sm space-y-1">
                <div>
                  <span className="text-muted-foreground">Course: </span>
                  <span className="font-medium">{transferCourse.name}</span>
                  {transferCourse.course_code && (
                    <span className="text-muted-foreground"> ({transferCourse.course_code})</span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground">Current owner: </span>
                  <span className="font-medium">{transferCourse.teacher_name}</span>
                  {transferCourse.teacher_email && (
                    <span className="text-muted-foreground"> · {transferCourse.teacher_email}</span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label>New owner</Label>
                <Popover open={comboOpen} onOpenChange={setComboOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={comboOpen}
                      className="w-full justify-between font-normal"
                    >
                      {selectedTeacher
                        ? `${selectedTeacher.name}${selectedTeacher.email ? ` · ${selectedTeacher.email}` : ""}`
                        : "Select a teacher…"}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Search teachers…" />
                      <CommandList>
                        <CommandEmpty>No teachers found.</CommandEmpty>
                        <CommandGroup>
                          {eligibleTeachers.map((t) => (
                            <CommandItem
                              key={t.id}
                              value={`${t.name} ${t.email ?? ""}`}
                              onSelect={() => {
                                setSelectedTeacherId(t.id);
                                setComboOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  selectedTeacherId === t.id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <div className="flex flex-col">
                                <span>{t.name}</span>
                                {t.email && (
                                  <span className="text-xs text-muted-foreground">{t.email}</span>
                                )}
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="keep-collab"
                  checked={keepAsCollaborator}
                  onCheckedChange={(v) => setKeepAsCollaborator(!!v)}
                />
                <Label htmlFor="keep-collab" className="font-normal cursor-pointer">
                  Keep previous owner as collaborator
                </Label>
              </div>

              <div className="rounded-md bg-muted/40 p-3 text-xs space-y-1">
                <div className="font-medium text-foreground">Impact</div>
                {impact ? (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-muted-foreground">
                    <div>Enrollments: <span className="text-foreground">{impact.enrollments}</span></div>
                    <div>Collaborators: <span className="text-foreground">{impact.collaborators}</span></div>
                    <div>Assessment questions: <span className="text-foreground">{impact.assessments}</span></div>
                    <div>Lesson plan weeks: <span className="text-foreground">{impact.weeks}</span></div>
                  </div>
                ) : (
                  <div className="text-muted-foreground">Loading…</div>
                )}
                <div className="text-muted-foreground pt-1">
                  All course content (enrollments, lesson plan, assessments) stays with the course.
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferCourse(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleTransfer} disabled={!selectedTeacherId || submitting}>
              {submitting ? "Transferring…" : "Transfer ownership"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteCourse}
        onOpenChange={(o) => { if (!o) { setDeleteCourse(null); setDeleteConfirm(""); } }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete course</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  This will permanently delete <strong>{deleteCourse?.name}</strong>
                  {deleteCourse?.course_code ? ` (${deleteCourse.course_code})` : ""}, including all
                  enrollments, lesson plan, assessments, materials, results, chat history, and feedback.
                  This cannot be undone.
                </p>
                <div className="rounded-md bg-muted/40 p-3 text-xs space-y-1">
                  <div className="font-medium text-foreground">Will be removed</div>
                  {deleteImpact ? (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-muted-foreground">
                      <div>Enrollments: <span className="text-foreground">{deleteImpact.enrollments}</span></div>
                      <div>Collaborators: <span className="text-foreground">{deleteImpact.collaborators}</span></div>
                      <div>Assessment questions: <span className="text-foreground">{deleteImpact.assessments}</span></div>
                      <div>Lesson plan weeks: <span className="text-foreground">{deleteImpact.weeks}</span></div>
                    </div>
                  ) : (
                    <div className="text-muted-foreground">Loading…</div>
                  )}
                </div>
                <div>
                  <Label htmlFor="delete-course-confirm" className="text-xs">
                    Type <code className="text-foreground">{deleteCourse?.name}</code> to confirm
                  </Label>
                  <Input
                    id="delete-course-confirm"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    autoComplete="off"
                    className="mt-1"
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting || deleteConfirm.trim() !== (deleteCourse?.name ?? "").trim()}
              onClick={(e) => { e.preventDefault(); handleDelete(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete course"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CourseProfileDialog
        course={profileCourse}
        open={!!profileCourse}
        onOpenChange={(o) => { if (!o) setProfileCourse(null); }}
        onChanged={loadCourses}
      />
      </TabsContent>
      </Tabs>
    </div>

  );
};

export default AdminCourses;
