import { Inbox, Settings2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pendingLearningPathRequests, type LearningPath, type LearningPathType } from "@/lib/learningPaths";

interface Props {
  paths: LearningPath[];
  types: LearningPathType[];
  professors: { id: string; name: string | null; email: string | null }[];
  onReview: (path: LearningPath) => void;
}

export default function LearningPathRequestsCard({ paths, types, professors, onReview }: Props) {
  const requests = pendingLearningPathRequests(paths);
  return <Card>
    <CardHeader className="pb-3">
      <CardTitle className="flex items-center gap-2 text-base">
        <Inbox className="h-4 w-4 text-primary" /> Learning path requests
        <Badge variant="secondary" className="text-[10px]">{requests.length} pending</Badge>
      </CardTitle>
    </CardHeader>
    <CardContent className="space-y-3">
      {requests.length === 0 ? <p className="text-sm text-muted-foreground">No learning path requests waiting for review.</p> : requests.map(path => {
        const professor = professors.find(item => item.id === path.created_by);
        const track = types.find(item => item.id === path.requested_type_id);
        return <div key={path.id} className="rounded-lg border p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-full space-y-1 sm:basis-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-words font-medium">{path.name}</span>
                <Badge variant="outline" className="text-[10px]">{track?.name ?? "Unavailable track"}</Badge>
              </div>
              <p className="break-words text-xs text-muted-foreground">
                {professor?.name ?? "Unknown professor"}{professor?.email ? ` · ${professor.email}` : ""}
                {` · Requested ${new Date(path.created_at).toLocaleDateString()}`}
              </p>
              {path.description && <p className="whitespace-pre-wrap break-words text-xs text-foreground/80">{path.description}</p>}
            </div>
            <Button size="sm" variant="outline" onClick={() => onReview(path)} aria-label={`Review request for ${path.name}`}>
              <Settings2 className="mr-2 h-3.5 w-3.5" />Review Request
            </Button>
          </div>
        </div>;
      })}
    </CardContent>
  </Card>;
}