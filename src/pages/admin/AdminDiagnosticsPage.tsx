import { useSearchParams, Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import DiagnosticsAnalytics from "@/components/admin/DiagnosticsAnalytics";
import EmploymentDiagnosticsAdmin from "@/components/admin/pathwayDiagnostics/EmploymentDiagnosticsAdmin";

const AdminDiagnosticsPage = () => {
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope") === "pathways" ? "pathways" : "courses";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1">
            <Link to="/admin/dashboard"><ArrowLeft className="mr-1 h-4 w-4" />Dashboard</Link>
          </Button>
          <h1 className="text-2xl font-bold">Diagnostics</h1>
        </div>
        <Tabs value={scope} onValueChange={(v) => setParams(v === "pathways" ? { scope: v } : {})}>
          <TabsList>
            <TabsTrigger value="courses">Academic courses</TabsTrigger>
            <TabsTrigger value="pathways">Employment pathways</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {scope === "courses" ? <DiagnosticsAnalytics /> : <EmploymentDiagnosticsAdmin />}
    </div>
  );
};
export default AdminDiagnosticsPage;
