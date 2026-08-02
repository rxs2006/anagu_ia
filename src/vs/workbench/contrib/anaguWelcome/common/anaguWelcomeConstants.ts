/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Anagu IA contributors.
 *  Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

export const ANAGU_WELCOME_MODULE_ID = 'workbench.contrib.anaguWelcome';

export const ANAGU_WELCOME_CATEGORY_ID = 'AnaguSetup';

export const ANAGU_WELCOME_COMMANDS = {
open: 'workbench.action.anagu.openWelcome',
configureEngine: 'anagu.engine.configure',
testEngine: 'anagu.engine.testConnection',
openChat: 'anagu.chat.open'
} as const;

export const ANAGU_WELCOME_CONTEXT = {
engineConfigured: 'anagu.engine.configured',
engineConnected: 'anagu.engine.connected',
modelConfigured: 'anagu.model.configured'
} as const;

export const ANAGU_ENGINE_CONFIGURATION = {
	mode: 'anagu.engine.mode',
	localEndpoint: 'anagu.engine.localEndpoint',
	remoteEndpoint: 'anagu.engine.remoteEndpoint',
	model: 'anagu.engine.model'
} as const;

export type AnaguEngineMode = 'local' | 'remote';
