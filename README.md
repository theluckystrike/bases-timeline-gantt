# Bases Timeline & Gantt

View Obsidian Bases (`.base`) files and note folders with YAML frontmatter date ranges on a native horizontal timeline and Gantt chart on desktop and mobile. Instead of scanning plain tables or exporting tasks to external project tools, open a live schedule inside Obsidian with color-coded bars, group headers, Week, Month, and Quarter zoom levels, and a vertical Today marker.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-timeline-gantt/HEAD/docs/bases-timeline-gantt.gif" alt="Switching Bases Timeline & Gantt between Week, Month, and Quarter zoom levels on a Q4 project roadmap" width="720">

Free features read your `.base` filter definitions and YAML frontmatter (`start`, `start_date`, `end`, `due`, `end_date`, `status`, `group`, and `priority`) without modifying notes on disk. Optional Pro features add interactive bar date shifting and resizing with atomic YAML rewrites and 1-click Undo, dependency arrows with overdue and critical-path highlighting, milestone diamond markers, and deterministic SVG and Markdown Mermaid Gantt exports.

## Features

### Native horizontal timeline and zoom levels

Run `Open timeline view` or select the Gantt ribbon icon to inspect notes across `Week`, `Month`, and `Quarter` zoom levels. Use the toolbar source dropdown to switch between the entire vault, any `.base` file, or a folder. Selecting a `.base` file reads its folder filters, tag filters, and `groupBy` property to scope and group rows automatically.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-timeline-gantt/HEAD/docs/timeline-month-view.png" alt="Bases Timeline & Gantt view in Month zoom showing Platform and Release groups, color-coded bars, and the red Today marker" width="720">

Bars are color-coded by status and priority. Select any note title in the sidebar to open that note in a new workspace tab, select any bar or milestone to inspect and adjust its dates from the selection schedule bar, filter items with the search box, or select `Today` to scroll to the current date line.

### Pro scheduling, dependency arrows, milestones, and exports

Pro turns the timeline into an interactive planning workspace backed by plain Markdown YAML frontmatter.

- Shift or resize timeline bars directly and atomically rewrite YAML start/end frontmatter with 1-click Undo while preserving comments and CRLF.
- Draw depends_on and blocked_by dependency arrows and highlight overdue tasks and the critical path.
- Render single-date deadlines and milestone: true notes as diamond markers on the timeline.
- Export any timeline view as a standalone SVG graphic or a Markdown Mermaid Gantt block.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-timeline-gantt/HEAD/docs/timeline-pro-dependencies.png" alt="Bases Timeline & Gantt in Pro mode showing dependency connectors, diamond milestone markers, overdue highlights, and bar shift controls" width="720">

Shifting or extending a bar updates existing date keys via `vault.process` while keeping `# comments`, quotes, body text, and CRLF or LF endings intact. Select `Undo` to restore the exact prior dates. Dependency arrows connect `depends_on` and `blocked_by` wikilinks, overdue incomplete items and the longest critical path highlight clearly, and `Mermaid` or `SVG` writes deterministic files into your export folder.

### Property mapping and Pro settings

Configure the default zoom level, start and end YAML keys, group and status keys, default folder scope, and Pro toggles in Settings.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-timeline-gantt/HEAD/docs/settings-pro.png" alt="Bases Timeline & Gantt settings tab showing zoom level, YAML property mapping, Pro scheduling toggles, and the Pro catalog value card" width="720">

Free settings update open timeline views right away, alongside the NoteMods Pro catalog card and GitHub Sponsors sign-in controls.

### Interactive What Pro adds demos

Run `What Pro adds` from the command palette, Settings, or any Pro notice to try all four Pro features on in-memory sample data before sponsoring.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-timeline-gantt/HEAD/docs/what-pro.png" alt="What Pro adds modal displaying interactive in-memory demos for YAML date shifting, critical path analysis, milestones, and Mermaid or SVG export" width="720">

Every demo runs in memory and never reads or writes vault files.

## Install

Use Obsidian 1.13.4 or newer on Windows, macOS, Linux, iOS, or Android (`isDesktopOnly` is `false`).

1. Open Settings, go to Community plugins, select Browse, and search for Bases Timeline & Gantt.
2. Select Install, then select Enable.
3. For a manual install, copy `main.js`, `manifest.json`, and `styles.css` from the latest release into `.obsidian/plugins/bases-timeline-gantt/`, reload community plugins, and enable it.

## Usage

1. Add `start` (or `start_date`) and `end` (or `due`) YAML frontmatter dates in `YYYY-MM-DD` format to your project notes, plus optional `group`, `status`, `priority`, `milestone`, and `depends_on` fields.
2. Run `Open timeline view` from the command palette or select the Gantt ribbon icon.
3. Pick a `.base` file, folder, or the entire vault in the toolbar source dropdown, and switch between `Week`, `Month`, and `Quarter` zoom levels.
4. Select any note title in the sidebar to open that note in a new tab, or select any bar or milestone to open the selection schedule bar.
5. With Pro active, use `-1w`, `-1d`, `+1d`, `+1w`, `-end`, and `+end` in the selection schedule bar to adjust dates atomically, select `Undo` to revert the last change, or select `Mermaid` or `SVG` to export the active view.

No default hotkeys are bound so your existing shortcuts stay conflict-free.

## Settings

- `Default zoom level` selects `Week`, `Month`, or `Quarter` as the initial scale when opening a new timeline tab.
- `Start date properties` and `End date properties` list comma-separated YAML frontmatter keys checked in order (`start, start_date` and `end, due, end_date` by default).
- `Group property` and `Status property` map the YAML keys used for section headers, bar colors, and completed-task detection (`group` and `status` by default).
- `Default folder scope` and `Show confirmation notices` control the initial vault folder filter and confirmation notices after date edits, Undo actions, or exports.
- `Show what's new after updates` controls the background release summary tab, alongside Pro toggles for `Interactive bar shifting and resizing`, `Show dependency arrows`, `Highlight critical path and overdue items`, `Show milestone diamonds`, and `Export folder`.

After a minor or major update, this plugin opens one What's new tab in the background. The tab and settings card suggest other NoteMods plugins and Zovo Chat and link to notemods.com for feedback ([privacy](https://notemods.com/privacy/)). The tab sends no data. Turn the tab off in Settings.

## FAQ

Does the free version modify my notes or `.base` files?

No. Free features only read cached metadata and `.base` filter definitions. Notes are only modified when you explicitly trigger a Pro bar shift, resize, Undo, or chart export.

How does Pro date editing keep my YAML frontmatter safe?

Date edits use `vault.process` to update only the target start and end lines inside the opening frontmatter block. Inline `# comments`, quotes, unrelated keys, Markdown body content, and CRLF or LF line endings are preserved verbatim, and 1-click Undo restores the exact prior dates.

What happens if a note has only a `due` date or `start` is after `end`?

A note with only a `due` date is treated as a single-day milestone. If a note has an inverted date range where `start` is later than `end`, the plugin normalizes the span safely so the bar renders without errors.

Can I use custom frontmatter keys such as `begin` and `deadline`?

Yes. Add your preferred property names to `Start date properties` and `End date properties` in Settings.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $9 a month or more, or $29 once. A total payment of $29 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=bases-timeline-gantt&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Bases Timeline & Gantt makes no network requests. Sign in uses the GitHub device flow. Bases Timeline & Gantt sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Bases Timeline & Gantt sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.

## More tools from the same developer

If you also use Visual Studio Code, browse [vscode.zovo.one](https://vscode.zovo.one/) for 145 offline VS Code extensions that each do one job.

## Support

Visit the [GitHub repository](https://github.com/theluckystrike/bases-timeline-gantt) for source code, releases, and bug reports. Include your operating system, Obsidian version, sample frontmatter, and zoom settings when reporting an issue. Released under the MIT license.
