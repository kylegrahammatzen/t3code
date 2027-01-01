import { describe, expect, it } from "vite-plus/test";

import { externalHtmlFolderResource } from "./externalHtmlPreview";

describe("externalHtmlFolderResource", () => {
  it("uses the containing directory and only the entry name, including literal URL characters", () => {
    expect(
      externalHtmlFolderResource("/reviews/June 3/夏 #1%.html", "/workspace", "/home/alex"),
    ).toEqual({
      _tag: "draft-workspace-file",
      cwd: "/reviews/June 3",
      path: "夏 #1%.html",
    });
    expect(
      externalHtmlFolderResource("D:\\work\\gallery/index.HTM", "C:/work", "C:/Users/Alex"),
    ).toEqual({
      _tag: "draft-workspace-file",
      cwd: "D:/work/gallery",
      path: "index.HTM",
    });
  });

  it("leaves workspace pages on their thread grant", () => {
    expect(
      externalHtmlFolderResource("C:/Work/dir/index.html", "c:\\work", "C:/Users/Alex"),
    ).toBeNull();
    expect(externalHtmlFolderResource("/work/index.html", "/work", "/home/alex")).toBeNull();
  });

  it("keeps the home directory, its ancestors and unknown hosts file-only", () => {
    expect(externalHtmlFolderResource("/home/alex/page.html", "/work", "/home/alex")).toBeNull();
    expect(externalHtmlFolderResource("/home/page.html", "/work", "/home/alex")).toBeNull();
    expect(
      externalHtmlFolderResource("C:/USERS/alex/page.htm", "D:/repo", "c:\\Users\\Alex"),
    ).toBeNull();
    expect(externalHtmlFolderResource("/reviews/page.html", "/work", undefined)).toBeNull();
    expect(externalHtmlFolderResource("/reviews/page.html", undefined, "/home/alex")).toBeNull();
    expect(externalHtmlFolderResource("C:/reviews/page.html", "/work", "/home/alex")).toBeNull();
  });

  it.each([
    "/index.html",
    "C:/index.html",
    "//host/share/page.html",
    "\\\\host\\share\\page.html",
    "/C:/reviews/index.html",
    "/reviews/../index.html",
    "C:/reviews/./index.html",
    "/reviews/.hidden.html",
    "/reviews/file.pdf",
    "/reviews/file.png",
    "/reviews/file.html.exe",
    "/reviews/file.html:other.html",
    "/reviews/sub\\index.html",
    "/reviews/\u202Egpj.html",
    "/reviews/file\n.html",
    "~/reviews/index.html",
    "relative/page.html",
  ])("keeps single-file access for %j", (path) => {
    expect(
      externalHtmlFolderResource(
        path,
        "/workspace",
        path.startsWith("C:") ? "C:/Users/Alex" : "/home/alex",
      ),
    ).toBeNull();
  });
});
