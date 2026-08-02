/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { IStringDictionary } from '../../../../../base/common/collections.js';
import { localize } from '../../../../../nls.js';
import { branding } from '../../../../../anagu/common/branding.js';
import type { IConfigurationPropertySchema } from '../../../../../platform/configuration/common/configurationRegistry.js';

export const DEFAULT_LOCAL_ECHO_EXCLUDE: ReadonlyArray<string> = ['vim', 'vi', 'nano', 'tmux'];

export const enum TerminalTypeAheadSettingId {
	LocalEchoLatencyThreshold = 'terminal.integrated.localEchoLatencyThreshold',
	LocalEchoEnabled = 'terminal.integrated.localEchoEnabled',
	LocalEchoExcludePrograms = 'terminal.integrated.localEchoExcludePrograms',
	LocalEchoStyle = 'terminal.integrated.localEchoStyle',
}

export interface ITerminalTypeAheadConfiguration {
	localEchoLatencyThreshold: number;
	localEchoExcludePrograms: ReadonlyArray<string>;
	localEchoEnabled: 'auto' | 'on' | 'off';
	localEchoStyle: 'bold' | 'dim' | 'italic' | 'underlined' | 'inverted' | string;
}

export const terminalTypeAheadConfiguration: IStringDictionary<IConfigurationPropertySchema> = {
	[TerminalTypeAheadSettingId.LocalEchoLatencyThreshold]: {
		description: branding.isAnagu ? localize('anagu.terminal.integrated.localEchoLatencyThreshold', "Tempo de atraso de rede, em milissegundos, a partir do qual as edições locais serão exibidas no terminal sem aguardar a confirmação do servidor. Se '0', o eco local permanecerá sempre ativo. Se '-1', será desativado.") : localize('terminal.integrated.localEchoLatencyThreshold', "Length of network delay, in milliseconds, where local edits will be echoed on the terminal without waiting for server acknowledgement. If '0', local echo will always be on, and if '-1' it will be disabled."),
		type: 'integer',
		minimum: -1,
		default: 30,
		tags: ['preview'],
	},
	[TerminalTypeAheadSettingId.LocalEchoEnabled]: {
		markdownDescription: branding.isAnagu ? localize('anagu.terminal.integrated.localEchoEnabled', "Quando o eco local deve ser habilitado. Esta opção substituirá {0}", '`#terminal.integrated.localEchoLatencyThreshold#`') : localize('terminal.integrated.localEchoEnabled', "When local echo should be enabled. This will override {0}", '`#terminal.integrated.localEchoLatencyThreshold#`'),
		type: 'string',
		enum: ['on', 'off', 'auto'],
		enumDescriptions: [
			branding.isAnagu ? localize('anagu.terminal.integrated.localEchoEnabled.on', "Sempre habilitado") : localize('terminal.integrated.localEchoEnabled.on', "Always enabled"),
			branding.isAnagu ? localize('anagu.terminal.integrated.localEchoEnabled.off', "Sempre desabilitado") : localize('terminal.integrated.localEchoEnabled.off', "Always disabled"),
			branding.isAnagu ? localize('anagu.terminal.integrated.localEchoEnabled.auto', "Habilitado apenas para áreas de trabalho remotas") : localize('terminal.integrated.localEchoEnabled.auto', "Enabled only for remote workspaces")
		],
		default: 'off',
		tags: ['preview'],
	},
	[TerminalTypeAheadSettingId.LocalEchoExcludePrograms]: {
		description: branding.isAnagu ? localize('anagu.terminal.integrated.localEchoExcludePrograms', "O eco local será desabilitado quando qualquer um desses programas for identificado no título do terminal.") : localize('terminal.integrated.localEchoExcludePrograms', "Local echo will be disabled when any of these program names are found in the terminal title."),
		type: 'array',
		items: {
			type: 'string',
			uniqueItems: true
		},
		default: DEFAULT_LOCAL_ECHO_EXCLUDE,
		tags: ['preview'],
	},
	[TerminalTypeAheadSettingId.LocalEchoStyle]: {
		description: branding.isAnagu ? localize('anagu.terminal.integrated.localEchoStyle', "Estilo do texto exibido pelo eco local do terminal; pode ser um estilo de fonte ou uma cor RGB.") : localize('terminal.integrated.localEchoStyle', "Terminal style of locally echoed text; either a font style or an RGB color."),
		default: 'dim',
		anyOf: [
			{
				enum: ['bold', 'dim', 'italic', 'underlined', 'inverted', '#ff0000'],
			},
			{
				type: 'string',
				format: 'color-hex',
			}
		],
		tags: ['preview'],
	},
};
