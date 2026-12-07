import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, BarChart3, BookOpen, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, Code2, Lightbulb, MessageSquare, RefreshCw, Search, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/contexts/AppContext";
import { buildAcademicDashboard, type AcademicDashboardModel, type CodingStudent, type DashboardRawData, type TheoryStudent } from "@/lib/academicDashboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CourseStatusBanner from "@/components/CourseStatusBanner";
import CourseCollaborators from "@/components/CourseCollaborators";
import AcademicMasteryHeatmap from "./AcademicMasteryHeatmap";
import AcademicCodingHeatmap from "./AcademicCodingHeatmap";
import AcademicMasterySection from "./AcademicMasterySection";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface TeachingInsight {
  text: string;
  concepts: string[];
  type: "weak_spot" | "strength" | "split_class" | "overall_trend";
}

interface AcademicCourseDashboardProps {
  courseId: string;
}

function percent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

function scorePercent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)}%`;
}

function decimal(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}

function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return { data: rows, error: null };
  }
}

function MetricCard({ label, value, detail, icon: Icon }: { label: string; value: string | number; detail: string; icon: typeof Users }) {
  return (
    <Card className="shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-3xl font-semibold tracking-normal tabular-nums">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
          </div>
          <div className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-4 w-4" /></div>
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="rounded-lg border border-dashed px-5 py-10 text-center"><p className="text-sm font-medium">{title}</p><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>;
}

function Improvement({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const points = Math.round(value * 100);
  return <span className={cn("font-medium tabular-nums", points > 0 ? "text-success" : points < 0 ? "text-destructive" : "text-muted-foreground")}>{points > 0 ? "+" : ""}{points} pts</span>;
}

export default function AcademicCourseDashboard({ courseId }: AcademicCourseDashboardProps) {
  const { currentCourse } = useApp();
  const [raw, setRaw] = useState<DashboardRawData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sections, setSections] = useState<string[]>([]);
  const [selectedSection, setSelectedSection] = useState("all");
  const [codingActivated, setCodingActivated] = useState(false);
  const [activeTab, setActiveTab] = useState("theory");
  const [search, setSearch] = useState("");
  const [selectedTheoryStudent, setSelectedTheoryStudent] = useState<TheoryStudent | null>(null);
  const [selectedCodingStudent, setSelectedCodingStudent] = useState<CodingStudent | null>(null);
  const [insights, setInsights] = useState<TeachingInsight[]>([]);
  const [insightsGeneratedAt, setInsightsGeneratedAt] = useState<string | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [insightsRefreshing, setInsightsRefreshing] = useState(false);
  const [insightsMessage, setInsightsMessage] = useState<string | null>(null);
  const [dismissedInsights, setDismissedInsights] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [courseRes, enrollmentsRes, weeksRes, conceptsRes, conceptMasteryRes, courseMasteryRes, assessmentsRes, diagnosticsRes, examsRes, exercisesRes, attemptsRes, chatRes, environmentsRes] = await Promise.all([
      supabase.from("courses").select("sections, internal_coding_environments_enabled, external_coding_environments_enabled").eq("id", courseId).maybeSingle(),
      supabase.from("enrollments").select("student_id, section, suspended_at").eq("course_id", courseId),
      supabase.from("lesson_plan_weeks").select("week_number, week_name, is_coding_week, concepts").eq("course_id", courseId).order("week_number"),
      supabase.from("concepts").select("id, concept_code").eq("course_id", courseId),
      supabase.from("student_concept_mastery").select("student_id, concept_id, mastery_score").eq("course_id", courseId),
      supabase.from("student_course_mastery").select("student_id, mastery_score").eq("course_id", courseId),
      fetchAll<DashboardRawData["assessments"][number]>((from, to) => supabase.from("assessment_results").select("student_id, mode, quiz_day, exam_id, score, total_questions, created_at, mastery_score").eq("course_id", courseId).order("id").range(from, to)),
      supabase.from("diagnostic_results").select("student_id, created_at").eq("course_id", courseId),
      supabase.from("course_exams").select("id, archived_at").eq("course_id", courseId),
      supabase.from("coding_exercises").select("id, title, week_number, published").eq("course_id", courseId),
      fetchAll<DashboardRawData["attempts"][number]>((from, to) => supabase.from("coding_attempts").select("student_id, exercise_id, passed, cases_passed, cases_total, score, created_at").eq("course_id", courseId).order("id").range(from, to)),
      supabase.from("chat_sessions").select("user_id, updated_at").eq("course_id", courseId),
      supabase.from("configured_environments").select("id").eq("course_id", courseId).eq("is_enabled", true).limit(1),
    ]);
    const errors = [courseRes, enrollmentsRes, weeksRes, conceptsRes, conceptMasteryRes, courseMasteryRes, assessmentsRes, diagnosticsRes, examsRes, exercisesRes, attemptsRes, chatRes].map((result) => result.error).filter(Boolean);
    if (errors.length) {
      setLoadError("Some dashboard data could not be loaded. Please try again.");
      setRaw(null);
      setLoading(false);
      return;
    }
    const enrollments = (enrollmentsRes.data ?? []) as DashboardRawData["enrollments"];
    const studentIds = [...new Set(enrollments.map((row) => row.student_id))];
    const profilesRes = studentIds.length ? await supabase.from("profiles").select("id, name, email").in("id", studentIds) : { data: [], error: null };
    if (profilesRes.error) {
      setLoadError("Student names could not be loaded. Please try again.");
      setRaw(null);
      setLoading(false);
      return;
    }
    setSections(Array.isArray(courseRes.data?.sections) ? courseRes.data.sections : []);
    setCodingActivated(Boolean(courseRes.data?.internal_coding_environments_enabled || courseRes.data?.external_coding_environments_enabled || environmentsRes.data?.length));
    setRaw({
      enrollments,
      profiles: profilesRes.data ?? [],
      weeks: weeksRes.data ?? [],
      concepts: conceptsRes.data ?? [],
      conceptMastery: conceptMasteryRes.data ?? [],
      courseMastery: courseMasteryRes.data ?? [],
      assessments: assessmentsRes.data,
      diagnostics: diagnosticsRes.data ?? [],
      exams: examsRes.data ?? [],
      exercises: exercisesRes.data ?? [],
      attempts: attemptsRes.data,
      chatSessions: chatRes.data ?? [],
    });
    setLoading(false);
  }, [courseId]);

  const loadInsights = useCallback(async () => {
    setInsightsLoading(true);
    setInsightsMessage(null);
    const { count, error: countError } = await supabase.from("student_concept_mastery").select("*", { count: "exact", head: true }).eq("course_id", courseId);
    if (countError) {
      setInsightsMessage("Teaching insights could not be loaded.");
      setInsightsLoading(false);
      return;
    }
    if (!count) {
      setInsights([]);
      setInsightsMessage("Insights will appear after students complete assessments.");
      setInsightsLoading(false);
      return;
    }
    const { data, error } = await supabase.from("course_teaching_insights").select("insights, generated_at").eq("course_id", courseId).maybeSingle();
    if (error) {
      setInsightsMessage("Teaching insights could not be loaded.");
    } else if (data?.generated_at) {
      setInsights((data.insights as unknown as TeachingInsight[]) ?? []);
      setInsightsGeneratedAt(data.generated_at);
    } else {
      setInsights([]);
      setInsightsMessage("No insights generated yet. Select Refresh to generate them.");
    }
    setInsightsLoading(false);
  }, [courseId]);

  useEffect(() => {
    setSelectedSection("all");
    setActiveTab("theory");
    setSearch("");
    setSelectedTheoryStudent(null);
    setSelectedCodingStudent(null);
    setDismissedInsights(new Set());
    setInsights([]);
    setInsightsGeneratedAt(null);
    void load();
    void loadInsights();
  }, [load, loadInsights]);

  useEffect(() => {
    if (!codingActivated && activeTab !== "theory") setActiveTab("theory");
  }, [codingActivated, activeTab]);

  const model = useMemo(() => raw ? buildAcademicDashboard(raw, selectedSection) : null, [raw, selectedSection]);
  const filteredTheoryStudents = useMemo(() => model?.theory.students.filter((student) => `${student.name} ${student.email ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [], [model, search]);
  const filteredCodingStudents = useMemo(() => model?.coding.students.filter((student) => `${student.name} ${student.email ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [], [model, search]);

  const refreshInsights = async () => {
    setInsightsRefreshing(true);
    setInsightsMessage(null);
    const { data, error } = await supabase.functions.invoke("generate-teaching-insights", { body: { course_id: courseId, force_refresh: true } });
    if (error || data?.error) {
      const message = data?.error || error?.message || "Insights could not be refreshed.";
      setInsightsMessage(message);
      toast({ title: "Couldn't refresh insights", description: message, variant: "destructive" });
    } else {
      setInsights((data?.insights as TeachingInsight[]) ?? []);
      setInsightsGeneratedAt(data?.generated_at ?? null);
      setDismissedInsights(new Set());
      if (data?.empty) setInsightsMessage("Insights will appear after students complete assessments.");
    }
    setInsightsRefreshing(false);
  };

  const visibleInsights = insights.filter((_, index) => !dismissedInsights.has(index));
  const selectedSectionLabel = selectedSection === "all" ? "All sections" : selectedSection;

  return (
    <div className="mx-auto max-w-[1500px] p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-primary"><BookOpen className="h-4 w-4" /> Academic Course</div>
          <h1 className="mt-2 font-heading text-3xl font-bold tracking-normal">Course Dashboard</h1>
          <p className="mt-1 text-base text-muted-foreground">{currentCourse?.name || "Course"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{selectedSectionLabel} · {model?.enrolledCount ?? "—"} enrolled students</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sections.length > 0 && (
            <Select value={selectedSection} onValueChange={(value) => { setSelectedSection(value); setSearch(""); }}>
              <SelectTrigger className="w-[180px] bg-card" aria-label="Filter dashboard by section"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sections</SelectItem>
                {sections.map((section) => <SelectItem key={section} value={section}>{section}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="icon" onClick={() => { void load(); void loadInsights(); }} disabled={loading} aria-label="Refresh dashboard"><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button>
        </div>
      </div>

      <CourseStatusBanner />

      {loading ? (
        <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-32" />)}</div><Skeleton className="h-72" /><Skeleton className="h-80" /></div>
      ) : loadError || !model ? (
        <Card><CardContent className="flex flex-col items-center gap-3 py-12 text-center"><AlertCircle className="h-8 w-8 text-destructive" /><p className="font-medium">{loadError || "Dashboard data is unavailable."}</p><Button onClick={() => void load()}>Try again</Button></CardContent></Card>
      ) : (
        <Tabs value={activeTab} onValueChange={(value) => { setActiveTab(value); setSearch(""); }} className="space-y-6">
          {codingActivated && (
            <TabsList className="h-auto w-full justify-start gap-6 rounded-none border-b bg-transparent p-0">
              <TabsTrigger value="theory" className="rounded-none border-b-2 border-transparent px-1 py-3 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">Theory</TabsTrigger>
              <TabsTrigger value="coding" className="rounded-none border-b-2 border-transparent px-1 py-3 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">Coding</TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="theory" className="mt-0 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <MetricCard label="Active students" value={model.activeStudents} detail="Active in the last 14 days" icon={Users} />
              <MetricCard label="Chat sessions" value={model.totalSessions} detail="Conversations in this course" icon={MessageSquare} />
              <MetricCard label="Assessment completion" value={percent(model.theory.assessmentCompletion)} detail="Weekly quizzes and active exams" icon={ClipboardCheck} />
            </div>

            <div className="grid min-w-0 items-start gap-6">
              <AcademicMasterySection title="Unit & concept mastery" description="Class mastery across assessed students" average={percent(model.theory.averageMastery)} kind="theory">
                <AcademicMasteryHeatmap key={`${courseId}:${selectedSection}`} units={model.theory.units} students={model.theory.students} onStudentSelect={setSelectedTheoryStudent} />
              </AcademicMasterySection>
              <Card className="shadow-sm">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /> Teaching insights</CardTitle><CardDescription className="mt-1.5">Suggestions from current mastery data</CardDescription></div><Button variant="ghost" size="icon" onClick={() => void refreshInsights()} disabled={insightsRefreshing} aria-label="Refresh teaching insights"><RefreshCw className={cn("h-4 w-4", insightsRefreshing && "animate-spin")} /></Button></div>
                  {insightsGeneratedAt && <p className="text-xs text-muted-foreground">Updated {timeAgo(insightsGeneratedAt)}</p>}
                </CardHeader>
                <CardContent className="grid gap-3 md:grid-cols-2">
                  {insightsLoading ? <><Skeleton className="h-20" /><Skeleton className="h-20" /></> : visibleInsights.length ? visibleInsights.map((insight) => {
                    const originalIndex = insights.indexOf(insight);
                    const Icon = insight.type === "weak_spot" ? AlertCircle : insight.type === "split_class" ? AlertTriangle : insight.type === "strength" ? CheckCircle2 : Lightbulb;
                    const label = insight.type === "weak_spot" ? "Weak spot" : insight.type === "split_class" ? "Split class" : insight.type === "strength" ? "Strength" : "Overall trend";
                    return <div key={originalIndex} className="rounded-lg border bg-muted/20 p-3"><div className="flex items-start gap-2"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p className="flex-1 text-sm">{insight.text}</p><Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setDismissedInsights((current) => new Set(current).add(originalIndex))} aria-label={`Dismiss insight ${originalIndex + 1}`}><X className="h-3.5 w-3.5" /></Button></div><div className="mt-2 flex flex-wrap gap-1.5"><Badge variant="secondary">{label}</Badge>{(insight.concepts ?? []).map((concept) => <Badge key={concept} variant="outline">{concept}</Badge>)}</div></div>;
                  }) : <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{insightsMessage || "No visible insights. Refresh to generate an updated view."}</p>}
                </CardContent>
              </Card>
            </div>

            <Collapsible defaultOpen>
            <Card className="shadow-sm">
              <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between"><div><CollapsibleTrigger asChild><Button variant="ghost" className="group h-auto max-w-full gap-2 whitespace-normal p-0 text-left hover:bg-transparent" aria-label="Toggle theory student performance"><CardTitle>Student performance</CardTitle><Badge variant="secondary">{model.enrolledCount}</Badge><ChevronDown className="h-4 w-4 transition-transform group-data-[state=closed]:-rotate-90" /></Button></CollapsibleTrigger><CardDescription className="mt-1.5">Enrolled students and their current theory progress</CardDescription></div><div className="relative w-full sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search students" className="pl-9" aria-label="Search theory students" /></div></CardHeader>
              <CollapsibleContent><CardContent>
                <Table className="min-w-[780px]">
                  <TableHeader><TableRow className="bg-muted/40 hover:bg-muted/40"><TableHead>Student</TableHead><TableHead>Theory mastery</TableHead><TableHead>Units completed</TableHead><TableHead>Assessment average</TableHead><TableHead>Improvement</TableHead><TableHead><span className="sr-only">Details</span></TableHead></TableRow></TableHeader>
                  <TableBody>{filteredTheoryStudents.map((student) => <TableRow key={student.id}><TableCell><p className="font-medium">{student.name}</p>{student.email && <p className="text-xs text-muted-foreground">{student.email}</p>}</TableCell><TableCell>{percent(student.mastery)}</TableCell><TableCell>{student.unitsCompleted} / {student.totalUnits}</TableCell><TableCell>{scorePercent(student.assessmentAverage)}</TableCell><TableCell><Improvement value={student.improvement} /></TableCell><TableCell><Button variant="ghost" size="icon" onClick={() => setSelectedTheoryStudent(student)} aria-label={`View theory details for ${student.name}`}><ChevronRight className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody>
                </Table>
                {!filteredTheoryStudents.length && <EmptyState title={model.theory.students.length ? "No matching students" : "No enrolled students"} description={model.theory.students.length ? "Try a different name or email." : "Students will appear here after they join this section."} />}
              </CardContent></CollapsibleContent>
            </Card>
            </Collapsible>
          </TabsContent>

          <TabsContent value="coding" className="mt-0 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <MetricCard label="Active students" value={model.activeStudents} detail="Active in the last 14 days" icon={Users} />
              <MetricCard label="Chat sessions" value={model.totalSessions} detail="Conversations in this course" icon={MessageSquare} />
              <MetricCard label="Problems attempted" value={model.coding.problemsAttempted.toLocaleString()} detail="Unique student-problem pairs" icon={Code2} />
              <MetricCard label="Problems solved" value={model.coding.problemsSolved.toLocaleString()} detail="All test cases passed" icon={CheckCircle2} />
              <MetricCard label="Solve rate" value={percent(model.coding.solveRate)} detail="Solved out of attempted problems" icon={BarChart3} />
              <MetricCard label="Average attempts" value={decimal(model.coding.averageAttempts)} detail="Submissions per attempted problem" icon={RefreshCw} />
            </div>
            <AcademicMasterySection title="Unit & problem mastery" description="Best test accuracy across assessed students" average={percent(model.coding.averageMastery)} kind="coding">
              <AcademicCodingHeatmap key={`${courseId}:${selectedSection}`} units={model.coding.units} students={model.coding.students} onStudentSelect={setSelectedCodingStudent} />
            </AcademicMasterySection>
              <Card className="shadow-sm">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /> Teaching insights</CardTitle><CardDescription className="mt-1.5">Suggestions from current theory mastery data</CardDescription></div><Button variant="ghost" size="icon" onClick={() => void refreshInsights()} disabled={insightsRefreshing} aria-label="Refresh teaching insights"><RefreshCw className={cn("h-4 w-4", insightsRefreshing && "animate-spin")} /></Button></div>
                  {insightsGeneratedAt && <p className="text-xs text-muted-foreground">Updated {timeAgo(insightsGeneratedAt)}</p>}
                </CardHeader>
                <CardContent className="grid gap-3 md:grid-cols-2">
                  {insightsLoading ? <><Skeleton className="h-20" /><Skeleton className="h-20" /></> : visibleInsights.length ? visibleInsights.map((insight) => {
                    const originalIndex = insights.indexOf(insight);
                    const Icon = insight.type === "weak_spot" ? AlertCircle : insight.type === "split_class" ? AlertTriangle : insight.type === "strength" ? CheckCircle2 : Lightbulb;
                    const label = insight.type === "weak_spot" ? "Weak spot" : insight.type === "split_class" ? "Split class" : insight.type === "strength" ? "Strength" : "Overall trend";
                    return <div key={originalIndex} className="rounded-lg border bg-muted/20 p-3"><div className="flex items-start gap-2"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><p className="flex-1 text-sm">{insight.text}</p><Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setDismissedInsights((current) => new Set(current).add(originalIndex))} aria-label={`Dismiss insight ${originalIndex + 1}`}><X className="h-3.5 w-3.5" /></Button></div><div className="mt-2 flex flex-wrap gap-1.5"><Badge variant="secondary">{label}</Badge>{(insight.concepts ?? []).map((concept) => <Badge key={concept} variant="outline">{concept}</Badge>)}</div></div>;
                  }) : <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{insightsMessage || "No visible insights. Refresh to generate an updated view."}</p>}
                </CardContent>
              </Card>
            <Collapsible defaultOpen>
            <Card className="shadow-sm">
              <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between"><div><CollapsibleTrigger asChild><Button variant="ghost" className="group h-auto max-w-full gap-2 whitespace-normal p-0 text-left hover:bg-transparent" aria-label="Toggle coding student performance"><CardTitle>Student performance</CardTitle><Badge variant="secondary">{model.enrolledCount}</Badge><ChevronDown className="h-4 w-4 transition-transform group-data-[state=closed]:-rotate-90" /></Button></CollapsibleTrigger><CardDescription className="mt-1.5">Published coding exercises and submitted solutions</CardDescription></div><div className="relative w-full sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search students" className="pl-9" aria-label="Search coding students" /></div></CardHeader>
              <CollapsibleContent><CardContent>
                <Table className="min-w-[700px]"><TableHeader><TableRow className="bg-muted/40 hover:bg-muted/40"><TableHead>Student</TableHead><TableHead>Attempted</TableHead><TableHead>Solved</TableHead><TableHead>Solve rate</TableHead><TableHead>Average attempts</TableHead><TableHead><span className="sr-only">Details</span></TableHead></TableRow></TableHeader><TableBody>{filteredCodingStudents.map((student) => <TableRow key={student.id}><TableCell><p className="font-medium">{student.name}</p>{student.email && <p className="text-xs text-muted-foreground">{student.email}</p>}</TableCell><TableCell>{student.attempted}</TableCell><TableCell>{student.solved}</TableCell><TableCell>{percent(student.solveRate)}</TableCell><TableCell>{decimal(student.averageAttempts)}</TableCell><TableCell><Button variant="ghost" size="icon" onClick={() => setSelectedCodingStudent(student)} aria-label={`View coding details for ${student.name}`}><ChevronRight className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table>
                {!filteredCodingStudents.length && <EmptyState title={model.coding.students.length ? "No matching students" : "No enrolled students"} description={model.coding.students.length ? "Try a different name or email." : "Students will appear here after they join this section."} />}
              </CardContent></CollapsibleContent>
            </Card>
            </Collapsible>
          </TabsContent>
        </Tabs>
      )}

      <div className="mt-8"><CourseCollaborators /></div>

      <Sheet open={!!selectedTheoryStudent} onOpenChange={(open) => { if (!open) setSelectedTheoryStudent(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selectedTheoryStudent && <><SheetHeader><SheetTitle>{selectedTheoryStudent.name}</SheetTitle><SheetDescription>{selectedTheoryStudent.email || "Theory progress and concept mastery"}</SheetDescription></SheetHeader><div className="mt-6 grid grid-cols-2 gap-3"><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Theory mastery</p><p className="mt-1 text-2xl font-semibold">{percent(selectedTheoryStudent.mastery)}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Units completed</p><p className="mt-1 text-2xl font-semibold">{selectedTheoryStudent.unitsCompleted} / {selectedTheoryStudent.totalUnits}</p></div></div><h3 className="mb-3 mt-8 text-sm font-semibold">Concept mastery</h3><div className="space-y-4">{selectedTheoryStudent.concepts.map((concept) => <div key={concept.id}><div className="mb-1.5 flex items-center justify-between gap-3 text-sm"><span>{concept.name}</span><span className="text-muted-foreground">{concept.score === null ? "Not assessed" : percent(concept.score)}</span></div><Progress value={(concept.score ?? 0) * 100} className="h-2" /></div>)}</div>{!selectedTheoryStudent.concepts.length && <EmptyState title="No concepts yet" description="This course has no concepts to report." />}</>}
        </SheetContent>
      </Sheet>

      <Sheet open={!!selectedCodingStudent} onOpenChange={(open) => { if (!open) setSelectedCodingStudent(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selectedCodingStudent && <><SheetHeader><SheetTitle>{selectedCodingStudent.name}</SheetTitle><SheetDescription>{selectedCodingStudent.email || "Coding submissions and test-case progress"}</SheetDescription></SheetHeader><div className="mt-6 grid grid-cols-3 gap-3"><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Attempted</p><p className="mt-1 text-2xl font-semibold">{selectedCodingStudent.attempted}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Solved</p><p className="mt-1 text-2xl font-semibold">{selectedCodingStudent.solved}</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Solve rate</p><p className="mt-1 text-2xl font-semibold">{percent(selectedCodingStudent.solveRate)}</p></div></div><h3 className="mb-3 mt-8 text-sm font-semibold">Submitted problems</h3><div className="space-y-3">{selectedCodingStudent.exercises.map((exercise) => <div key={exercise.id} className="rounded-lg border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-medium">{exercise.title}</p><p className="mt-1 text-xs text-muted-foreground">Week {exercise.weekNumber} · {exercise.attempts} {exercise.attempts === 1 ? "submission" : "submissions"}</p></div><Badge variant={exercise.solved ? "default" : "secondary"}>{exercise.solved ? "Solved" : "In progress"}</Badge></div><p className="mt-3 text-sm text-muted-foreground">Best test result: {exercise.bestCasesPassed}{exercise.casesTotal !== null ? ` / ${exercise.casesTotal}` : ""}{exercise.bestScore !== null ? ` · Best score ${Math.round(exercise.bestScore)}%` : ""}</p></div>)}</div>{!selectedCodingStudent.exercises.length && <EmptyState title="No submissions yet" description="This student has not submitted a published coding problem." />}</>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
