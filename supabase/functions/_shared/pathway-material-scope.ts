export function isPathMaterialStoragePath(storagePath: string, pathId: string, moduleId: string) {
  const prefix = `${pathId}/pathway/${moduleId}/`;
  return storagePath.startsWith(prefix) && !storagePath.split("/").some(part => part === ".." || part === "." || part === "");
}