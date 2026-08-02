/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { IStringDictionary } from '../../../../../base/common/collections.js';
import { localize } from '../../../../../nls.js';
import { branding } from '../../../../../anagu/common/branding.js';
import type { IConfigurationPropertySchema } from '../../../../../platform/configuration/common/configurationRegistry.js';

export const enum TerminalAccessibilitySettingId {
	AccessibleViewPreserveCursorPosition = 'terminal.integrated.accessibleViewPreserveCursorPosition',
	AccessibleViewFocusOnCommandExecution = 'terminal.integrated.accessibleViewFocusOnCommandExecution',
}

export const enum TerminalAccessibleViewPreserveCursorPosition {
	Always = 'always',
}

export interface ITerminalAccessibilityConfiguration {
	accessibleViewPreserveCursorPosition: boolean | TerminalAccessibleViewPreserveCursorPosition;
	accessibleViewFocusOnCommandExecution: number;
}

export const terminalAccessibilityConfiguration: IStringDictionary<IConfigurationPropertySchema> = {
	[TerminalAccessibilitySettingId.AccessibleViewPreserveCursorPosition]: {
		markdownDescription: branding.isAnagu ? localize('anagu.terminal.integrated.accessibleViewPreserveCursorPosition', "Controla se a posição do cursor é preservada na visualização acessível do terminal.") : localize('terminal.integrated.accessibleViewPreserveCursorPosition', "Controls whether the cursor position is preserved in the terminal's accessible view."),
		type: ['boolean', 'string'],
		enum: [false, true, TerminalAccessibleViewPreserveCursorPosition.Always],
		enumDescriptions: [
			branding.isAnagu ? localize('anagu.terminal.integrated.accessibleViewPreserveCursorPosition.false', "Sempre posicionar o cursor na parte inferior do buffer.") : localize('terminal.integrated.accessibleViewPreserveCursorPosition.false', "Always position the cursor at the bottom of the buffer."),
			branding.isAnagu ? localize('anagu.terminal.integrated.accessibleViewPreserveCursorPosition.true', "Preservar a posição do cursor ao reabrir até que novo conteúdo chegue ao terminal.") : localize('terminal.integrated.accessibleViewPreserveCursorPosition.true', "Preserve the cursor position on reopen until new terminal content arrives."),
			branding.isAnagu ? localize('anagu.terminal.integrated.accessibleViewPreserveCursorPosition.always', "Sempre preservar a posição do cursor, inclusive quando novo conteúdo chegar ao terminal.") : localize('terminal.integrated.accessibleViewPreserveCursorPosition.always', "Always preserve the cursor position, including when new terminal content arrives.")
		],
		default: false,
	},
	[TerminalAccessibilitySettingId.AccessibleViewFocusOnCommandExecution]: {
		markdownDescription: branding.isAnagu ? localize('anagu.terminal.integrated.accessibleViewFocusOnCommandExecution', "Foca a visualização acessível do terminal quando um comando é executado.") : localize('terminal.integrated.accessibleViewFocusOnCommandExecution', "Focus the terminal accessible view when a command is executed."),
		type: 'boolean',
		default: false
	},
};
