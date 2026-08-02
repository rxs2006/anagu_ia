/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../../nls.js';
import { branding } from '../../../../../anagu/common/branding.js';
import { registerColor } from '../../../../../platform/theme/common/colorUtils.js';

export const terminalStickyScrollBackground = registerColor('terminalStickyScroll.background', null, branding.isAnagu ? localize('anagu.terminalStickyScroll.background','Cor de fundo da sobreposição de rolagem fixa do terminal.') : localize('terminalStickyScroll.background', 'The background color of the sticky scroll overlay in the terminal.'));

export const terminalStickyScrollHoverBackground = registerColor('terminalStickyScrollHover.background', {
	dark: '#2A2D2E',
	light: '#F0F0F0',
	hcDark: '#E48B39',
	hcLight: '#0f4a85'
}, branding.isAnagu ? localize('anagu.terminalStickyScrollHover.background','Cor de fundo da sobreposição de rolagem fixa do terminal quando o cursor estiver sobre ela.') : localize('terminalStickyScrollHover.background', 'The background color of the sticky scroll overlay in the terminal when hovered.'));

registerColor('terminalStickyScroll.border', {
	dark: null,
	light: null,
	hcDark: '#6fc3df',
	hcLight: '#0f4a85'
}, branding.isAnagu ? localize('anagu.terminalStickyScroll.border','Borda da sobreposição de rolagem fixa do terminal.') : localize('terminalStickyScroll.border', 'The border of the sticky scroll overlay in the terminal.'));
