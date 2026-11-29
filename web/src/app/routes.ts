// Tiny hash router: #/ (home), #/play/3, #/free, #/teach, #/teacher, #/teacher/new,
// #/teacher/edit/1001. Hash URLs need no server setup, work offline, and the
// browser's back button just works.

export type Route =
  | { page: "home" }
  | { page: "play"; levelId: number }
  | { page: "free" }
  | { page: "teach" }
  | { page: "teacher" }
  | { page: "maker"; editId: number | null };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : null);
  if (parts[0] === "play" && num(parts[1]) !== null) return { page: "play", levelId: num(parts[1])! };
  if (parts[0] === "free") return { page: "free" };
  if (parts[0] === "teach") return { page: "teach" };
  if (parts[0] === "teacher" && parts[1] === "new") return { page: "maker", editId: null };
  if (parts[0] === "teacher" && parts[1] === "edit" && num(parts[2]) !== null) {
    return { page: "maker", editId: num(parts[2]) };
  }
  if (parts[0] === "teacher") return { page: "teacher" };
  return { page: "home" };
}

export function href(route: Route): string {
  switch (route.page) {
    case "home":
      return "#/";
    case "play":
      return `#/play/${route.levelId}`;
    case "free":
      return "#/free";
    case "teach":
      return "#/teach";
    case "teacher":
      return "#/teacher";
    case "maker":
      return route.editId === null ? "#/teacher/new" : `#/teacher/edit/${route.editId}`;
  }
}

export function go(route: Route): void {
  window.location.hash = href(route);
}
