// Feature catalog for the What Pro adds modal.
import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: readonly WhatProFeature[] = [
	{
		id: 'interactive-date-edit',
		line: 'Shift or resize timeline bars directly and atomically rewrite YAML start/end frontmatter with 1-click Undo while preserving comments and CRLF.',
		gate: { file: 'src/main.ts', text: 'proNotice(DATE_EDIT_PRO_LEAD)' },
	},
	{
		id: 'dependencies-critical-path',
		line: 'Draw depends_on and blocked_by dependency arrows and highlight overdue tasks and the critical path.',
		gate: { file: 'src/settings.ts', text: 'proNotice(DEPENDENCIES_PRO_LEAD)' },
	},
	{
		id: 'milestone-diamonds',
		line: 'Render single-date deadlines and milestone: true notes as diamond markers on the timeline.',
		gate: { file: 'src/settings.ts', text: 'proNotice(MILESTONES_PRO_LEAD)' },
	},
	{
		id: 'svg-mermaid-export',
		line: 'Export any timeline view as a standalone SVG graphic or a Markdown Mermaid Gantt block.',
		gate: { file: 'src/main.ts', text: 'proNotice(EXPORT_PRO_LEAD)' },
	},
];
