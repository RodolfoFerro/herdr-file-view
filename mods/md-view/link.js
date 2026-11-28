// Cmd/Ctrl-click a .md path in a terminal → open it rendered in a pane to the right.
import { run } from "herdr";

export function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine) return "pass"; // remote: the usual opener
  run("pane.split", { direction: "right", pane: source.pane ?? undefined, mod: "md-view", props: { file: link.path } });
  return "handled";
}
