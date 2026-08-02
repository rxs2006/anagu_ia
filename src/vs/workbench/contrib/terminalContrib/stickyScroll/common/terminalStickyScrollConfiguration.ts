/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { IStringDictionary } from '../../../../../base/common/collections.js';
import { localize } from '../../../../../nls.js';
import { branding } from '../../../../../anagu/common/branding.js';
import type { IConfigurationPropertySchema } from '../../../../../platform/configuration/common/configurationRegistry.js';
import { TerminalSettingId } from '../../../../../platform/terminal/common/terminal.js';

export const enum TerminalStickyScrollSettingId {
	Enabled = 'terminal.integrated.stickyScroll.enabled',
	MaxLineCount = 'terminal.integrated.stickyScroll.maxLineCount',
	IgnoredCommands = 'terminal.integrated.stickyScroll.ignoredCommands',
}

export interface ITerminalStickyScrollConfiguration {
	enabled: boolean;
	maxLineCount: number;
	ignoredCommands: string[];
}

export const terminalStickyScrollConfiguration: IStringDictionary<IConfigurationPropertySchema> = {
	[TerminalStickyScrollSettingId.Enabled]: {
		markdownDescription: branding.isAnagu ? localize('anagu.stickyScroll.enabled', "Exibe o comando atual no topo do terminal. Este recurso requer que a [integração com o shell]({0}) esteja ativada. Consulte {1}.", 'https://code.visualstudio.com/docs/terminal/shell-integration', `\`#${TerminalSettingId.ShellIntegrationEnabled}#\``) : localize('stickyScroll.enabled', "Shows the current command at the top of the terminal. This feature requires [shell integration]({0}) to be activated. See {1}.", 'https://code.visualstudio.com/docs/terminal/shell-integration', `\`#${TerminalSettingId.ShellIntegrationEnabled}#\``),
		type: 'boolean',
		default: true
	},
	[TerminalStickyScrollSettingId.MaxLineCount]: {
		markdownDescription: branding.isAnagu ? localize('anagu.stickyScroll.maxLineCount', "Define o número máximo de linhas fixas exibidas. As linhas fixas nunca ocuparão mais de 40% da área visível do terminal.") : localize('stickyScroll.maxLineCount', "Defines the maximum number of sticky lines to show. Sticky scroll lines will never exceed 40% of the viewport regardless of this setting."),
		type: 'number',
		default: 5,
		minimum: 1,
		maximum: 10
	},
	[TerminalStickyScrollSettingId.IgnoredCommands]: {
		markdownDescription: branding.isAnagu ? localize('anagu.stickyScroll.ignoredCommands', "Lista de comandos que não devem ativar a rolagem fixa. Quando um comando desta lista for detectado, a sobreposição será ocultada.") : localize('stickyScroll.ignoredCommands', "A list of commands that should not trigger sticky scroll. When a command from this list is detected, the sticky scroll overlay will be hidden."),
		type: 'array',
		items: {
			type: 'string'
		},
		default: [
			'clear',
			'cls',
			'clear-host',
			'agent',
			'agy',
			'copilot',
			'claude',
			'codex',
			'gemini'
		]
	},
};
