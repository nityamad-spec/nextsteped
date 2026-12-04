export const PATH_PORTAL_SECTIONS = [
  { key: "setup", title: "Pathway Setup" },
  { key: "assistant", title: "AI Assistant" },
  { key: "content", title: "Content Library" },
  { key: "analytics", title: "Pathway Analytics" },
  { key: "support", title: "Support" },
] as const;

export type PathNavigationRules = {
  enabled_sections: string[];
  owner_allowed_sections: string[];
  collaborator_allowed_sections: string[];
};
export type PathMemberRole = "owner" | "collaborator" | null;
export function defaultPathRules(stepKeys: string[]): PathNavigationRules {
  const keys = [...PATH_PORTAL_SECTIONS.map(section => section.key), ...stepKeys.map(key => `step:${key}`)];
  return { enabled_sections: [...keys], owner_allowed_sections: [...keys], collaborator_allowed_sections: [...keys] };
}
export function pathMemberRole(ownerId: string, userId: string | undefined, collaborators: { teacher_id: string }[]): PathMemberRole {
  if (!userId) return null;
  if (ownerId === userId) return "owner";
  return collaborators.some(item => item.teacher_id === userId) ? "collaborator" : null;
}
export function allowedPathSections(rules: PathNavigationRules, role: PathMemberRole): string[] {
  if (!role) return [];
  const permissions = role === "owner" ? rules.owner_allowed_sections : rules.collaborator_allowed_sections;
  return rules.enabled_sections.filter(section => permissions.includes(section));
}
export function canUsePathStep(allowed: string[], key: string): boolean {
  return allowed.includes("setup") && allowed.includes(`step:${key}`);
}