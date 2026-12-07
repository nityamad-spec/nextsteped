import { Outlet, useLocation } from "react-router-dom";
import { LayoutDashboard, Lock, Route, MessageSquare, Library, HelpCircle, ListChecks } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { NavLink } from "@/components/NavLink";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTeacherSetupStatus } from "@/hooks/useTeacherSetupStatus";
import { useCourseNavPermissions } from "@/hooks/useCourseNavPermissions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import CourseSwitcher from "@/components/CourseSwitcher";
import { TEACHER_NAV, type TeacherNavItem } from "@/config/teacherNav";
import { useTeacherPathSelection } from "@/hooks/useTeacherPathSelection";
import { useLearningPathAccess } from "@/hooks/useLearningPathAccess";
import { PATH_PORTAL_SECTIONS } from "@/lib/learningPathNavigation";

const CourseTeacherLayout = () => {
  const { currentCourse } = useApp();
  const isMobile = useIsMobile();
  const { isComplete: setupComplete } = useTeacherSetupStatus();
  const { ready: permReady, isAllowed } = useCourseNavPermissions();
  const teacherNav = permReady ? TEACHER_NAV.filter((item) => isAllowed(item.path)) : [];
  // Course access is authoritative, including when setup is incomplete.
  const isLocked = (item: TeacherNavItem) =>
    !item.alwaysUnlocked && !setupComplete && !isAllowed(item.path);


  if (isMobile) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <header className="flex flex-col gap-2 border-b px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="font-heading text-lg font-bold">Next<span className="text-primary">Step</span></h1>
          </div>
          <CourseSwitcher />
        </header>
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
        <nav className="flex overflow-x-auto border-t bg-card">
          {teacherNav.map((item) => {
            const locked = isLocked(item);
            if (locked) {
              return (
                <Tooltip key={item.path}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="flex flex-1 flex-col items-center gap-1 py-2 text-muted-foreground/50 cursor-not-allowed relative"
                    >
                      <item.icon className="h-5 w-5" />
                      <Lock className="absolute top-1 right-1/3 h-2.5 w-2.5" />
                      <span className="text-[10px]">{item.title.split(" ")[0]}</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Complete your Course Setup to unlock this.</TooltipContent>
                </Tooltip>
              );
            }
            return (
              <NavLink key={item.path} to={item.path} end={false}
                className="flex flex-1 flex-col items-center gap-1 py-2 text-muted-foreground"
                activeClassName="text-primary"
              >
                <item.icon className="h-5 w-5" />
                <span className="text-[10px]">{item.title.split(" ")[0]}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="flex w-60 flex-col border-r bg-sidebar">
        <div className="border-b p-4 space-y-3">
          <div>
            <h1 className="font-heading text-xl font-bold">Next<span className="text-primary">Step</span></h1>
            <p className="mt-0.5 text-xs text-muted-foreground">Professor View</p>
          </div>
          <CourseSwitcher />
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {teacherNav.map((item) => {
            const locked = isLocked(item);
            if (locked) {
              return (
                <Tooltip key={item.path}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/40 cursor-not-allowed"
                    >
                      <item.icon className="h-4 w-4" />
                      <span className="flex-1 text-left">{item.title}</span>
                      <Lock className="h-3.5 w-3.5" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Complete your Course Setup to unlock this.</TooltipContent>
                </Tooltip>
              );
            }
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={false}
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
                activeClassName="bg-sidebar-accent text-primary font-medium"
              >
                <item.icon className="h-4 w-4" />
                {item.title}
              </NavLink>
            );
          })}
        </nav>

      </aside>

      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
};

function PathTeacherLayout({ pathId }: { pathId: string | null }) {
  const access = useLearningPathAccess(pathId ?? undefined);
  const isMobile = useIsMobile();
  const location = useLocation();
  const navigation = access.ready && !access.error && pathId ? PATH_PORTAL_SECTIONS.filter(item => access.allowed.includes(item.key)) : [];
  const icons = { analytics: LayoutDashboard, setup: ListChecks, assistant: MessageSquare, content: Library, support: HelpCircle };
  const links = navigation.map(item => { const Icon = icons[item.key] ?? Route; return <NavLink key={item.key}
    to={item.key === "setup" ? `/teacher/setup?tab=learning-paths&path=${pathId}` : `/teacher/learning-paths/${pathId}/${item.key}`}
    className={isMobile ? "flex shrink-0 items-center gap-2 px-3 py-3 text-xs text-muted-foreground" : "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent"}
    activeClassName="bg-sidebar-accent text-primary font-medium"><Icon className="h-4 w-4 shrink-0" />{item.title}</NavLink>; });
  const brand = <div><h1 className="font-heading text-xl font-bold">Next<span className="text-primary">Step</span></h1><p className="mt-0.5 text-xs text-muted-foreground">Professor View</p></div>;
  return <div className={isMobile ? "flex min-h-screen flex-col bg-background" : "flex min-h-screen bg-background"}>
    {isMobile ? <header className="space-y-3 border-b p-4">{brand}<CourseSwitcher /></header> : <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar"><div className="space-y-3 border-b p-4">{brand}<CourseSwitcher /></div><nav aria-label="Learning path navigation" className="flex-1 space-y-1 p-3">{links}</nav></aside>}
    <main key={location.pathname} className="min-w-0 flex-1 overflow-auto"><Outlet /></main>
    {isMobile && <nav aria-label="Learning path navigation" className="flex overflow-x-auto border-t bg-card">{links}</nav>}
  </div>;
}

export default function TeacherLayout() {
  const { pathId, pathMode } = useTeacherPathSelection();
  return pathMode ? <PathTeacherLayout pathId={pathId} /> : <CourseTeacherLayout />;
}
