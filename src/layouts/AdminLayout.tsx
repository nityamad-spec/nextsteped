import { Outlet } from "react-router-dom";
import { Shield, LayoutDashboard, BookOpen, GraduationCap, Users, Bug, GitBranch, Activity, Server, ClipboardCheck } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { NavLink } from "@/components/NavLink";

const navItems = [
  { title: "Dashboard", url: "/admin/dashboard", icon: LayoutDashboard },
  { title: "Courses and Learning Paths", url: "/admin/courses", icon: BookOpen },
  { title: "Project Environments", url: "/admin/project-environments", icon: Server },
  { title: "Students", url: "/admin/students", icon: GraduationCap },
  { title: "Teachers", url: "/admin/teachers", icon: Users },
  { title: "Screening Tests", url: "/admin/screening", icon: ClipboardCheck },
  { title: "Setup Debug", url: "/admin/setup-debug", icon: Bug },
  { title: "Setup Trace", url: "/admin/setup-trace", icon: GitBranch },
  { title: "Diagnostic Runs", url: "/admin/diagnostic-runs", icon: Activity },
];

function AdminSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";

  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Admin</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild className={item.url === "/admin/courses" && !collapsed ? "h-auto min-h-8" : undefined}>
                    <NavLink to={item.url} end className="hover:bg-muted/50" activeClassName="bg-muted text-primary font-medium">
                      <item.icon className="mr-2 h-4 w-4" />
                      {!collapsed && <span className="whitespace-normal">{item.title}</span>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

const AdminLayout = () => {
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <AdminSidebar />
        <div className="min-w-0 flex-1 flex flex-col">
          <header className="border-b bg-card">
            <div className="flex h-16 items-center justify-between px-6">
              <div className="flex items-center gap-3">
                <SidebarTrigger className="mr-2" />
                <Shield className="h-6 w-6 text-primary" />
                <h1 className="font-heading text-xl font-bold">
                  Next<span className="text-primary">Step</span> Admin
                </h1>
              </div>
            </div>
          </header>
          <main className="flex-1 p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default AdminLayout;
