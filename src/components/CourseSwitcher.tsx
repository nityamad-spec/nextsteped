import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronsUpDown, PlusCircle, BookOpen, Route, RefreshCw } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useTeacherNavPermissions } from "@/hooks/useTeacherNavPermissions";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { useTeacherPathSelection } from "@/hooks/useTeacherPathSelection";
import { pathSelectionKey, sortTeacherSelections, type TeacherSwitcherItem } from "@/lib/teacherSelection";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { cn } from "@/lib/utils";

const CourseSwitcher = ({ collapsed }: { collapsed?: boolean }) => {
  const { user } = useAuth();
  const { currentCourse, setCurrentCourse } = useApp();
  const { canCreateCourses, canCreateLearningPaths } = useTeacherNavPermissions();
  const pathsQuery = useLearningPaths();
  const { pathId, pathMode } = useTeacherPathSelection();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [courses, setCourses] = useState<TeacherSwitcherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setCourses([]);
    if (!user) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    const load = async () => {
      try {
        const [owned, memberships] = await Promise.all([
          supabase.from("courses").select("id,name,course_code,updated_at,lesson_plan_path,approval_status").eq("teacher_id", user.id),
          supabase.from("course_teachers").select("course_id").eq("teacher_id", user.id),
        ]);
        if (owned.error) throw owned.error;
        if (memberships.error) throw memberships.error;
        const collabIds = (memberships.data ?? []).map(m => m.course_id).filter(id => !owned.data?.some(c => c.id === id));
        const collaborated = collabIds.length ? await supabase.from("courses").select("id,name,course_code,updated_at,lesson_plan_path,approval_status").in("id", collabIds) : { data: [], error: null };
        if (collaborated.error) throw collaborated.error;
        if (!cancelled) setCourses([...(owned.data ?? []), ...(collaborated.data ?? [])].map(course => ({
          id: course.id, kind: "course", name: course.name, subtitle: course.course_code ?? "Academic course", updatedAt: course.updated_at,
          destination: course.approval_status !== "approved" || !course.lesson_plan_path ? "/teacher/setup?tab=courses" : "/teacher/courses/dashboard",
        })));
      } catch { if (!cancelled) setLoadError(true); }
      finally { if (!cancelled) setLoading(false); }
    };
    void load();
    return () => { cancelled = true; };
  }, [user?.id, retry]);

  const paths: TeacherSwitcherItem[] = (pathsQuery.data?.paths ?? []).map(path => ({
    id: path.id, kind: "path", name: path.name, updatedAt: path.updated_at ?? path.created_at,
    subtitle: !path.type_id ? "Pending approval" : pathsQuery.data?.types.find(type => type.id === path.type_id)?.name ?? "Learning path",
    destination: `/teacher/setup?tab=learning-paths&path=${encodeURIComponent(path.id)}`,
  }));
  const items = sortTeacherSelections([...courses, ...paths]);
  const activeId = pathMode ? pathId : currentCourse?.id ?? localStorage.getItem("currentCourseId");
  const active = items.find(item => item.id === activeId && item.kind === (pathMode ? "path" : "course"));
  const pending = loading || pathsQuery.isLoading;
  const label = active?.name ?? (pending ? "Loading…" : pathMode ? "Select learning path" : "Select course or learning path");
  const canCreate = canCreateCourses || canCreateLearningPaths;
  const switchTo = (item: TeacherSwitcherItem) => {
    setOpen(false);
    if (item.kind === "path") {
      if (user) localStorage.setItem(pathSelectionKey(user.id), item.id);
      navigate(item.destination);
      return;
    }
    // Course hooks retain their existing full reload, but never receive a path ID.
    setCurrentCourse({ id: item.id, name: item.name, term: "First Semester", sections: [], objectives: [], enrollmentCode: "", syllabusUploaded: false, materialsUploaded: false, published: false });
    localStorage.setItem("currentCourseId", item.id);
    window.location.assign(item.destination);
  };
  const ActiveIcon = pathMode ? Route : BookOpen;
  if (collapsed) return canCreate ? <Button variant="outline" size="icon" className="w-full" onClick={() => navigate("/teacher/courses/new")} title="Add new course or learning path"><PlusCircle className="h-3.5 w-3.5" /></Button> : null;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="outline" role="combobox" aria-label="Course or learning path" aria-expanded={open} className="h-auto min-h-12 w-full justify-between gap-2 bg-card px-3 py-2 text-left shadow-sm">
      <div className="flex min-w-0 items-center gap-2"><ActiveIcon className="h-4 w-4 shrink-0 text-primary" /><div className="min-w-0"><p className="truncate text-xs font-medium">{label}</p>{active && <p className="truncate text-[10px] font-normal text-muted-foreground">{active.subtitle}</p>}</div></div><ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </Button></PopoverTrigger>
    <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] p-0" align="start"><Command><CommandList>
      {pending && <p className="px-3 py-2 text-sm text-muted-foreground">Loading…</p>}
      {(loadError || pathsQuery.isError) && <div role="alert" className="p-3 text-sm"><p>Could not load {loadError ? "courses" : "learning paths"}.</p><Button size="sm" variant="ghost" onClick={() => { setRetry(value => value + 1); void pathsQuery.refetch(); }}><RefreshCw className="h-3.5 w-3.5" />Retry</Button></div>}
      {!pending && !loadError && !pathsQuery.isError && !items.length && <CommandEmpty>No courses or learning paths yet.</CommandEmpty>}
      {!!items.length && <CommandGroup heading="Your courses & learning paths">{items.map(item => {
        const Icon = item.kind === "course" ? BookOpen : Route;
        return <CommandItem key={`${item.kind}:${item.id}`} value={`${item.kind}:${item.id} ${item.name} ${item.subtitle}`} onSelect={() => switchTo(item)} className="gap-2">
          <Icon className="h-4 w-4 shrink-0 text-primary" /><div className="min-w-0 flex-1"><p className="truncate text-sm">{item.name}</p><p className="truncate text-[10px] text-muted-foreground">{item.subtitle}</p></div>
          <Badge variant={item.kind === "path" ? "secondary" : "outline"} className="shrink-0 text-[10px]">{item.kind === "path" ? "Path" : "Course"}</Badge><Check className={cn("h-4 w-4 shrink-0", active?.id === item.id && active.kind === item.kind ? "text-primary opacity-100" : "opacity-0")} />
        </CommandItem>;
      })}</CommandGroup>}
      {canCreate && <><CommandSeparator /><CommandGroup><CommandItem onSelect={() => { setOpen(false); navigate("/teacher/courses/new"); }} className="gap-2 text-primary"><PlusCircle className="h-4 w-4" />Add new course or learning path</CommandItem></CommandGroup></>}
    </CommandList></Command></PopoverContent>
  </Popover>;
};
export default CourseSwitcher;
