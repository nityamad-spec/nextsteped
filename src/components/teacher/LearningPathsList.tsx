import { Link } from "react-router-dom";
import { ArrowRight, Lock, RefreshCw, Plus } from "lucide-react";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useTeacherNavPermissions } from "@/hooks/useTeacherNavPermissions";
import RenameLearningPathButton from "./RenameLearningPathButton";

export default function LearningPathsList() {
  const query = useLearningPaths();
  const { canCreateLearningPaths } = useTeacherNavPermissions();
  if (query.isLoading) return <p className="py-8 text-muted-foreground">Loading learning paths…</p>;
  if (query.isError) return <div role="alert"><p>Could not load learning paths.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw /> Retry</Button></div>;
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="font-heading text-2xl font-bold">Your Learning Paths</h1>{canCreateLearningPaths && <Button asChild><Link to="/teacher/courses/new"><Plus />Request Learning Path</Link></Button>}</div>
    {!query.data?.paths.length && <p className="border-y py-8 text-muted-foreground">No learning paths assigned yet.</p>}
    <div className="divide-y">{query.data?.paths.map(path => <div key={path.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
      <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h2 className="min-w-0 break-words font-semibold">{path.name}</h2><RenameLearningPathButton path={path} /></div><p className="mt-1 break-words text-sm text-muted-foreground">{path.description}</p><Badge variant="outline" className="mt-2">{query.data.types.find(type => type.id === path.type_id)?.name ?? (path.requested_type_id ? "Pending admin approval" : "Waiting for admin configuration")}</Badge>{!path.type_id && path.requested_type_id && <p className="mt-2 text-sm text-muted-foreground">Requested track: {query.data.types.find(type => type.id === path.requested_type_id)?.name}</p>}</div>
      <Button variant="outline" asChild><Link to={`/teacher/learning-paths/${path.id}/setup`}>{path.type_id ? <ArrowRight /> : <Lock />}{path.type_id ? "Open setup" : "View status"}</Link></Button>
    </div>)}</div>
  </section>;
}