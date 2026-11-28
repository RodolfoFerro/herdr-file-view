// Cmd/Ctrl-click a Markdown, YAML or JSON path in a terminal → open it in a viewer pane to the right.
import { run } from "herdr";

export function handleLink({ link, source }) {
  if (link.kind !== "file" || !link.path || source.machine) return "pass"; // remote: the usual opener
  run("pane.split", { direction: "right", pane: source.pane ?? undefined, mod: "file-view", props: { file: link.path } });
  return "handled";
}
