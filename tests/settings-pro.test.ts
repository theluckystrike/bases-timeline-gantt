import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFieldConfig, DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import { PLUGIN_ID, proGoUrl, proLabel, resetPro } from '../src/pro';
import { PRO_FEATURES } from '../src/pro-features';

describe('settings normalization and Pro helpers', () => {
	it('normalizes invalid or missing settings safely', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
		const custom = normalizeSettings({
			defaultZoom: 'quarter',
			startDateKeys: '  begin , start ',
			endDateKeys: '',
			defaultFolder: '/Projects/Q4/',
			exportFolder: '/Exports/Gantt/',
			showConfirmationNotices: false,
		});
		expect(custom.defaultZoom).toBe('quarter');
		expect(custom.startDateKeys).toBe('begin , start');
		expect(custom.endDateKeys).toBe(DEFAULT_SETTINGS.endDateKeys);
		expect(custom.defaultFolder).toBe('Projects/Q4');
		expect(custom.exportFolder).toBe('Exports/Gantt');
		expect(custom.showConfirmationNotices).toBe(false);

		const cfg = buildFieldConfig(custom);
		expect(cfg.startKeys).toEqual(['begin', 'start']);
	});

	it('builds attributed /pro/go links and keeps 0 hardcoded GitHub Sponsors URLs in src/', () => {
		expect(proGoUrl('settings')).toBe(`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=settings`);
		expect(proGoUrl('view-toolbar')).toBe(`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=view-toolbar`);
		expect(proLabel('Mermaid')).toBe('Mermaid (Pro)');
		expect(PRO_FEATURES).toHaveLength(4);

		const srcDir = resolve(__dirname, '../src');
		const tsFiles = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));
		for (const file of tsFiles) {
			const content = readFileSync(resolve(srcDir, file), 'utf8');
			expect(content, `${file} must not hardcode GitHub Sponsors URLs`).not.toContain(
				'github.com/sponsors',
			);
		}
		resetPro();
	});
});
