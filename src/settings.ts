import { PluginSettingTab, type App, type Setting, type SettingDefinitionItem } from 'obsidian';
import {
	proNoticeKind,
	redrawKeepFocus,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import { helloSettingItems } from './hello/settings';
import {
	DEFAULT_FIELD_CONFIG,
	normalizeVaultPath,
	normalizeZoomLevel,
	parseKeyList,
	type FieldConfig,
	type ZoomLevel,
} from './timeline-core';
import {
	DATE_EDIT_PRO_LEAD,
	DEPENDENCIES_PRO_LEAD,
	EXPORT_PRO_LEAD,
	MILESTONES_PRO_LEAD,
	PLUGIN_ID,
	PRO_LABEL,
	PRO_UI,
	isPro,
	proNotice,
} from './pro';
import type BasesTimelineGanttPlugin from './main';

export interface BasesTimelineGanttSettings {
	defaultZoom: ZoomLevel;
	startDateKeys: string;
	endDateKeys: string;
	groupKey: string;
	statusKey: string;
	priorityKey: string;
	defaultFolder: string;
	showConfirmationNotices: boolean;
	/** Pro: allow interactive bar shifting/resizing that rewrites YAML frontmatter. */
	enableDateEditing: boolean;
	/** Pro: render depends_on / blocked_by SVG connector arrows. */
	showDependencyArrows: boolean;
	/** Pro: highlight overdue incomplete items and critical path chain. */
	highlightCriticalAndOverdue: boolean;
	/** Pro: render single-date / milestone: true items as diamond markers. */
	showMilestoneDiamonds: boolean;
	/** Pro: destination vault folder for exported Mermaid Markdown and SVG files. */
	exportFolder: string;
}

export const DEFAULT_SETTINGS: BasesTimelineGanttSettings = {
	defaultZoom: 'month',
	startDateKeys: DEFAULT_FIELD_CONFIG.startKeys.join(', '),
	endDateKeys: DEFAULT_FIELD_CONFIG.endKeys.join(', '),
	groupKey: DEFAULT_FIELD_CONFIG.groupKey,
	statusKey: DEFAULT_FIELD_CONFIG.statusKey,
	priorityKey: DEFAULT_FIELD_CONFIG.priorityKey,
	defaultFolder: '',
	showConfirmationNotices: true,
	enableDateEditing: true,
	showDependencyArrows: true,
	highlightCriticalAndOverdue: true,
	showMilestoneDiamonds: true,
	exportFolder: 'Timeline-Exports',
};

function cleanPropKey(raw: unknown, fallback: string): string {
	if (typeof raw !== 'string') return fallback;
	const trimmed = raw.trim();
	return trimmed.length > 0 ? trimmed : fallback;
}

export function normalizeSettings(raw: unknown): BasesTimelineGanttSettings {
	const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
	const exportFolderRaw = typeof obj.exportFolder === 'string' ? normalizeVaultPath(obj.exportFolder) : '';
	return {
		defaultZoom: normalizeZoomLevel(obj.defaultZoom, DEFAULT_SETTINGS.defaultZoom),
		startDateKeys: cleanPropKey(obj.startDateKeys, DEFAULT_SETTINGS.startDateKeys),
		endDateKeys: cleanPropKey(obj.endDateKeys, DEFAULT_SETTINGS.endDateKeys),
		groupKey: cleanPropKey(obj.groupKey, DEFAULT_SETTINGS.groupKey),
		statusKey: cleanPropKey(obj.statusKey, DEFAULT_SETTINGS.statusKey),
		priorityKey: cleanPropKey(obj.priorityKey, DEFAULT_SETTINGS.priorityKey),
		defaultFolder: typeof obj.defaultFolder === 'string' ? normalizeVaultPath(obj.defaultFolder) : '',
		showConfirmationNotices: obj.showConfirmationNotices !== false,
		enableDateEditing: obj.enableDateEditing !== false,
		showDependencyArrows: obj.showDependencyArrows !== false,
		highlightCriticalAndOverdue: obj.highlightCriticalAndOverdue !== false,
		showMilestoneDiamonds: obj.showMilestoneDiamonds !== false,
		exportFolder: exportFolderRaw || DEFAULT_SETTINGS.exportFolder,
	};
}

export function buildFieldConfig(settings: BasesTimelineGanttSettings): FieldConfig {
	return {
		startKeys: parseKeyList(settings.startDateKeys, DEFAULT_FIELD_CONFIG.startKeys),
		endKeys: parseKeyList(settings.endDateKeys, DEFAULT_FIELD_CONFIG.endKeys),
		groupKey: settings.groupKey || DEFAULT_FIELD_CONFIG.groupKey,
		statusKey: settings.statusKey || DEFAULT_FIELD_CONFIG.statusKey,
		priorityKey: settings.priorityKey || DEFAULT_FIELD_CONFIG.priorityKey,
		dependsKey: DEFAULT_FIELD_CONFIG.dependsKey,
		blockedByKey: DEFAULT_FIELD_CONFIG.blockedByKey,
		milestoneKey: DEFAULT_FIELD_CONFIG.milestoneKey,
	};
}

export class BasesTimelineGanttSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: BasesTimelineGanttPlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const proActive = isPro();
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				type: 'group',
				heading: 'Timeline display',
				items: [
					{
						name: 'Default zoom level',
						desc: 'Initial horizontal time scale when opening the timeline view.',
						control: {
							type: 'dropdown',
							key: 'defaultZoom',
							defaultValue: DEFAULT_SETTINGS.defaultZoom,
							options: {
								week: 'Week',
								month: 'Month',
								quarter: 'Quarter',
							},
						},
					},
					{
						name: 'Start date properties',
						desc: 'Comma-separated YAML frontmatter keys checked in order for bar start dates.',
						control: {
							type: 'text',
							key: 'startDateKeys',
							placeholder: 'start, start_date',
						},
					},
					{
						name: 'End date properties',
						desc: 'Comma-separated YAML frontmatter keys checked in order for bar end or due dates.',
						control: {
							type: 'text',
							key: 'endDateKeys',
							placeholder: 'end, due, end_date',
						},
					},
					{
						name: 'Group property',
						desc: 'YAML frontmatter key used to group timeline rows under section headers.',
						control: {
							type: 'text',
							key: 'groupKey',
							placeholder: 'group',
						},
					},
					{
						name: 'Status property',
						desc: 'YAML frontmatter key used to color-code timeline bars and detect completed work.',
						control: {
							type: 'text',
							key: 'statusKey',
							placeholder: 'status',
						},
					},
					{
						name: 'Default folder scope',
						desc: 'Optional vault folder path to pre-select when opening the timeline (leave blank for entire vault).',
						control: {
							type: 'text',
							key: 'defaultFolder',
							placeholder: 'Projects',
						},
					},
					{
						name: 'Show confirmation notices',
						desc: 'Show brief notices after date updates, Undo actions, and chart exports.',
						control: {
							type: 'toggle',
							key: 'showConfirmationNotices',
							defaultValue: DEFAULT_SETTINGS.showConfirmationNotices,
						},
					},
				],
			},
			{
				type: 'group',
				heading: `${PRO_LABEL} scheduling and export`,
				items: [
					{
						name: 'Interactive bar shifting and resizing',
						desc: `${PRO_LABEL}. Show date shift and resize controls in the selected-item schedule bar to atomically rewrite YAML dates with 1-click Undo.`,
						control: {
							type: 'toggle',
							key: 'enableDateEditing',
							defaultValue: DEFAULT_SETTINGS.enableDateEditing,
						},
					},
					{
						name: 'Show dependency arrows',
						desc: `${PRO_LABEL}. Draw connectors between depends_on and blocked_by wikilink relationships.`,
						control: {
							type: 'toggle',
							key: 'showDependencyArrows',
							defaultValue: DEFAULT_SETTINGS.showDependencyArrows,
						},
					},
					{
						name: 'Highlight critical path and overdue items',
						desc: `${PRO_LABEL}. Emphasize overdue incomplete tasks and the longest dependency chain.`,
						control: {
							type: 'toggle',
							key: 'highlightCriticalAndOverdue',
							defaultValue: DEFAULT_SETTINGS.highlightCriticalAndOverdue,
						},
					},
					{
						name: 'Show milestone diamonds',
						desc: `${PRO_LABEL}. Render single-date deadlines and milestone: true notes as diamond markers.`,
						control: {
							type: 'toggle',
							key: 'showMilestoneDiamonds',
							defaultValue: DEFAULT_SETTINGS.showMilestoneDiamonds,
						},
					},
					{
						name: 'Export folder',
						desc: `${PRO_LABEL}. Vault folder where exported Mermaid Gantt Markdown and SVG files are written.`,
						control: {
							type: 'text',
							key: 'exportFolder',
							placeholder: proActive ? 'Timeline-Exports' : 'Timeline-Exports (Pro)',
						},
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		if (
			key === 'enableDateEditing' ||
			key === 'showDependencyArrows' ||
			key === 'highlightCriticalAndOverdue' ||
			key === 'showMilestoneDiamonds'
		) {
			return isPro() && this.plugin.settings[key];
		}
		if (key === 'exportFolder') {
			return isPro() ? this.plugin.settings.exportFolder : '';
		}
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (
			key === 'defaultZoom' ||
			key === 'startDateKeys' ||
			key === 'endDateKeys' ||
			key === 'groupKey' ||
			key === 'statusKey' ||
			key === 'priorityKey' ||
			key === 'defaultFolder' ||
			key === 'showConfirmationNotices'
		) {
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'enableDateEditing') {
			if (!isPro()) {
				proNotice(DATE_EDIT_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, enableDateEditing: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'showDependencyArrows' || key === 'highlightCriticalAndOverdue') {
			if (!isPro()) {
				proNotice(DEPENDENCIES_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'showMilestoneDiamonds') {
			if (!isPro()) {
				proNotice(MILESTONES_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, showMilestoneDiamonds: value });
			await this.plugin.saveSettings();
			this.plugin.refreshViews();
			return;
		}

		if (key === 'exportFolder') {
			if (!isPro()) {
				proNotice(EXPORT_PRO_LEAD);
				redrawKeepFocus(this);
				return;
			}
			this.plugin.settings = normalizeSettings({ ...this.plugin.settings, exportFolder: value });
			await this.plugin.saveSettings();
		}
	}
}
