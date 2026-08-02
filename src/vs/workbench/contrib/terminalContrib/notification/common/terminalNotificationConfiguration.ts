/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { IStringDictionary } from '../../../../../base/common/collections.js';
import { localize } from '../../../../../nls.js';
import { branding } from '../../../../../anagu/common/branding.js';
import type { IConfigurationPropertySchema } from '../../../../../platform/configuration/common/configurationRegistry.js';

export const enum TerminalOscNotificationsSettingId {
	EnableNotifications = 'terminal.integrated.enableNotifications',
}

export const terminalOscNotificationsConfiguration: IStringDictionary<IConfigurationPropertySchema> = {
	[TerminalOscNotificationsSettingId.EnableNotifications]: {
		description: branding.isAnagu ? localize('anagu.terminal.integrated.enableNotifications', "Controla se as notificações enviadas pelo terminal via OSC 99 são exibidas. Utiliza notificações internas da plataforma em vez das notificações da área de trabalho. Sons, ícones e filtros não são suportados.") : localize('terminal.integrated.enableNotifications', "Controls whether notifications sent from the terminal via OSC 99 are shown. This uses notifications inside the product instead of desktop notifications. Sounds, icons and filtering are not supported."),
		type: 'boolean',
		default: true
	},
};
