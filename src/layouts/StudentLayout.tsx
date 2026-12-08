import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Home, Route, MessageSquare, MessageSquareHeart, ClipboardCheck, MessagesSquare, FolderKanban, Briefcase } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { NavLink } from "@/components/NavLink";
import { useIsMobile } from "@/hooks/use-mobile";
import StudentCourseSwitcher from "@/components/StudentCourseSwitcher";
import AddCourseDialog from "@/components/AddCourseDialog";
import { useEnrolledCourseId } from "@/hooks/useEnrolledCourseId";
import { useCourseAccess } from "@/hooks/useCourseAccess";
import CourseSuspendedNotice from "@/components/student/CourseSuspendedNotice";
import { supabase } from "@/integrations/supabase/client";
import { useStudentPathId } from "@/hooks/useStudentPathway";
import { studentPathUrl } from "@/lib/studentPathwaySelection";
import { Button } from "@/components/ui/button";
import { useStudentPathNavigation } from "@/hooks/useStudentPathNavigation";
import { studentPageAllowed } from "@/lib/studentPathNavigation";

const studentNav: { title: string; path: string; icon: typeof Home; sub?: boolean }[] = [
  { title: "Home", path: "/student/home", icon: Home },
  { title: "Learning Path", path: "/student/learning-path", icon: Route },
  { title: "Teaching Assistant", path: "/student/chat", icon: MessageSquare },
  { title: "Feedback", path: "/student/feedback", icon: MessageSquareHeart },
  { title: "Pathway Diagnostics", path: "/student/pathway-diagnostics", icon: ClipboardCheck },
];

const pathwayNav: { title: string; page: "home" | "learning-path" | "communication" | "capstone" | "job-listings" | "pathway-diagnostics"; icon: typeof Home; sub?: boolean }[] = [
  { title: "Home", page: "home", icon: Home },
  { title: "Learning Path", page: "learning-path", icon: Route },
  { title: "Communication & Soft Skills", page: "communication", icon: MessagesSquare },
  { title: "Capstone Project", page: "capstone", icon: FolderKanban },
  { title: "Job Listings", page: "job-listings", icon: Briefcase },
  { title: "Pathway Diagnostics", page: "pathway-diagnostics", icon: ClipboardCheck },
];


const StudentLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { studentProfile } = useApp();
  const isMobile = useIsMobile();
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const enrolledCourseId = useEnrolledCourseId();
  const pathId = useStudentPathId();
  const studentNavigation = useStudentPathNavigation(pathId);
  const allowedSections = studentNavigation.data?.effective ?? [];
  const { suspended: courseSuspended } = useCourseAccess(enrolledCourseId);
  const [courseName, setCourseName] = useState<string | null>(null);

  useEffect(() => {
    if (!enrolledCourseId || !courseSuspended) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("courses")
        .select("name")
        .eq("id", enrolledCourseId)
        .maybeSingle();
      if (!cancelled) setCourseName(data?.name ?? null);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId, courseSuspended]);

  const nav = pathId ? pathwayNav.filter(item => studentPageAllowed(allowedSections, item.page)).map(item => ({ title: item.title, icon: item.icon, sub: item.sub, path: studentPathUrl(item.page, pathId) })) : studentNav;

  const unsupportedPathPage = pathId && !["/student/home", "/student/learning-path", "/student/communication", "/student/capstone", "/student/job-listings", "/student/pathway-diagnostics"].includes(location.pathname);
  const selectedPage = location.pathname.split("/").at(-1) ?? "home";
  const blockedStudentPage = pathId && !studentPageAllowed(allowedSections, selectedPage);
  const content = pathId && studentNavigation.isPending
    ? <p className="p-6 text-muted-foreground">Loading pathway access…</p>
    : pathId && studentNavigation.isError
    ? <div role="alert" className="space-y-3 p-6"><p>Could not check pathway access.</p><Button variant="outline" onClick={() => void studentNavigation.refetch()}>Try again</Button></div>
    : unsupportedPathPage || blockedStudentPage
    ? <div className="space-y-3 p-6"><h1 className="text-xl font-semibold">Not available for this learning pathway</h1><Button variant="outline" onClick={() => navigate(studentPathUrl("home", pathId))}>Go to Dashboard</Button></div>
    : courseSuspended && !pathId
    ? <CourseSuspendedNotice courseName={courseName} />
    : <Outlet />;


  if (isMobile) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-lg font-bold">Next<span className="text-primary">Step</span></h1>
            <div className="mt-1">
              <StudentCourseSwitcher onAddCourse={() => setAddCourseOpen(true)} />
            </div>
          </div>
        </header>
        <main className="flex-1 overflow-auto">
          {content}

        </main>
        <nav className={pathId ? "flex overflow-x-auto border-t bg-card" : "flex border-t bg-card"}>
          {nav.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={false}
              className={pathId ? "flex min-w-[76px] shrink-0 flex-col items-center gap-1 px-3 py-2 text-muted-foreground" : "flex flex-1 flex-col items-center gap-1 py-2 text-muted-foreground"}
              activeClassName="text-primary"
            >
              <item.icon className="h-5 w-5" />
              <span className="text-[10px]">{item.title.split(" ")[0]}</span>
            </NavLink>
          ))}
        </nav>
        <AddCourseDialog open={addCourseOpen} onOpenChange={setAddCourseOpen} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar">
        <div className="border-b p-4">
          <h1 className="font-heading text-xl font-bold">Next<span className="text-primary">Step</span></h1>
          <p className="mt-0.5 text-xs text-muted-foreground">Student View</p>
          <div className="mt-3">
            <StudentCourseSwitcher onAddCourse={() => setAddCourseOpen(true)} />
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {nav.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={false}
              className={`flex items-center gap-3 rounded-lg py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent ${item.sub ? "ml-3 pl-4 pr-3 border-l border-sidebar-border" : "px-3"}`}
              activeClassName="bg-sidebar-accent text-primary font-medium"
            >
              <item.icon className={item.sub ? "h-3.5 w-3.5" : "h-4 w-4"} />
              {item.title}
            </NavLink>
          ))}

        </nav>

        {studentProfile && (
          <div className="border-t p-4">
            <p className="text-xs text-muted-foreground">Logged in as</p>
            <p className="text-sm font-medium">{studentProfile.name}</p>
          </div>
        )}

      </aside>

      <main className="min-w-0 flex-1 overflow-auto">
        {content}

      </main>

      <AddCourseDialog open={addCourseOpen} onOpenChange={setAddCourseOpen} />
    </div>
  );
};

export default StudentLayout;
