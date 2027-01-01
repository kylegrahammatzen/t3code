import type { AssetResource } from "@t3tools/contracts/assets";
import { mediaFileReference } from "@t3tools/client-runtime/media-reference";
import {
  isPosixAbsolutePath,
  isSameOrInsideProjectPath,
  isWindowsDrivePath,
} from "@t3tools/shared/path";

/**
 * For a local HTML page outside the thread, use its directory as the preview
 * root. A relative entry asks T3 to apply the normal workspace HTML rules to
 * dependencies, including the type allowlist and canonical path checks.
 */
export function externalHtmlFolderResource(
  filePath: string,
  workspaceRoot: string | undefined,
  localHomeDirectory: string | undefined,
): Extract<AssetResource, { _tag: "draft-workspace-file" }> | null {
  if (
    !localHomeDirectory ||
    !workspaceRoot ||
    !/\.html?$/i.test(filePath) ||
    mediaFileReference(filePath, workspaceRoot).relativePath !== undefined
  ) {
    return null;
  }

  // Only use unambiguous local paths in the connected host's path format.
  const windows = isWindowsDrivePath(filePath);
  if (
    windows
      ? !isWindowsDrivePath(localHomeDirectory)
      : !isPosixAbsolutePath(filePath) || !isPosixAbsolutePath(localHomeDirectory)
  ) {
    return null;
  }
  const normalized = windows ? filePath.replaceAll("\\", "/") : filePath;
  const parts = normalized.slice(windows ? 3 : 1).split("/");
  if (
    parts.length < 2 ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        /[:\\\p{Cc}\p{Bidi_Control}]/u.test(part) ||
        (windows && /[. ]$/.test(part)),
    )
  ) {
    return null;
  }

  const name = parts.at(-1)!;
  const cwd = normalized.slice(0, normalized.lastIndexOf("/"));
  // A page directly in the home directory or an ancestor stays file-only.
  if (name.startsWith(".") || isSameOrInsideProjectPath(cwd, localHomeDirectory)) return null;
  return { _tag: "draft-workspace-file", cwd, path: name };
}
