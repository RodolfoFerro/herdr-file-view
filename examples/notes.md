# Release notes

Links to other files open in the same pane: [the config](app.yaml) · [the package](package.json).

## 2.4.1

- **Fixed** retries on the alerts service.
- Timeouts are now set per service in `app.yaml`.

| Service  | Retries | Status |
|----------|---------|--------|
| forecast | 3       | ok     |
| alerts   | 5       | ok     |

> Edit this file and save: the viewer reloads by itself.
