/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Anagu IA contributors.
 *  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

import product from '../../platform/product/common/product.js';
import { brandingEngine } from './brandingEngine.js';
import { brandingIcons } from './brandingIcons.js';
import { brandingMenu } from './brandingMenu.js';
import { brandingStrings } from './brandingStrings.js';
import { brandingWelcome } from './brandingWelcome.js';

export const branding = {
isAnagu: product.applicationName === 'anagu-ia',

product: {
name: 'Anagu IA',
developmentName: 'Anagu IA Dev',
applicationName: product.applicationName,
tagline: 'Desenvolvimento inteligente',
language: 'pt-BR'
},

menu: brandingMenu,
strings: brandingStrings,
welcome: brandingWelcome,
engine: brandingEngine,
icons: brandingIcons
} as const;

export type AnaguBranding = typeof branding;
