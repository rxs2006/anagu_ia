/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { promises } from 'fs';
import { tmpdir } from 'os';
import { join } from '../../common/path.js';
import { resolveNLSConfiguration } from '../../node/nls.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../common/utils.js';
import { getRandomTestPath } from './testUtils.js';

suite('NLS', () => {

	let testDir: string;

	setup(async () => {
		testDir = getRandomTestPath(tmpdir(), 'vsctests', 'nls');
		await promises.mkdir(testDir, { recursive: true });
	});

	teardown(() => promises.rm(testDir, { recursive: true, force: true }));

	test('resolves a built-in default language pack on first launch', async () => {
		await testBuiltInDefaultLanguagePack('test-commit');
	});

	test('resolves a built-in default language pack in development', async () => {
		await testBuiltInDefaultLanguagePack(undefined, true);
	});

	async function testBuiltInDefaultLanguagePack(commit: string | undefined, development = false): Promise<void> {
		const metadataPath = join(testDir, 'out');
		const userDataPath = join(testDir, 'user-data');
		const extensionPath = join(testDir, 'language-pack');
		const translationsPath = join(extensionPath, 'translations');
		await Promise.all([
			promises.mkdir(metadataPath, { recursive: true }),
			promises.mkdir(userDataPath, { recursive: true }),
			promises.mkdir(translationsPath, { recursive: true })
		]);
		await Promise.all([
			promises.writeFile(join(metadataPath, 'nls.keys.json'), JSON.stringify([['vs/test/module', ['hello']]])),
			promises.writeFile(join(metadataPath, 'nls.messages.json'), JSON.stringify(['Hello'])),
			promises.writeFile(join(extensionPath, 'package.json'), JSON.stringify({
				contributes: {
					localizations: [{
						languageId: 'pt-br',
						localizedLanguageName: 'português (Brasil)',
						translations: [{ id: 'vscode', path: './translations/main.i18n.json' }]
					}]
				}
			})),
			promises.writeFile(join(translationsPath, 'main.i18n.json'), JSON.stringify({
				contents: { 'vs/test/module': { hello: 'Olá' } }
			}))
		]);

		const vscodeDev = process.env['VSCODE_DEV'];
		if (development) {
			process.env['VSCODE_DEV'] = '1';
		} else {
			delete process.env['VSCODE_DEV'];
		}
		try {
			const result = await resolveNLSConfiguration({
				userLocale: 'pt-br',
				osLocale: 'en-us',
				commit,
				userDataPath,
				nlsMetadataPath: metadataPath,
				defaultLanguagePack: {
					language: 'pt-br',
					extensionId: 'ms-ceintl.vscode-language-pack-pt-br',
					extensionVersion: '1.0.0',
					extensionPath
				}
			});

			assert.strictEqual(result.resolvedLanguage, 'pt-br');
			assert.ok(result.languagePack);
			assert.deepStrictEqual(JSON.parse(await promises.readFile(result.languagePack.messagesFile, 'utf-8')), ['Olá']);
			assert.deepStrictEqual(JSON.parse(await promises.readFile(result.languagePack.translationsConfigFile, 'utf-8')), {
				vscode: join(extensionPath, 'translations/main.i18n.json')
			});
		} finally {
			if (vscodeDev === undefined) {
				delete process.env['VSCODE_DEV'];
			} else {
				process.env['VSCODE_DEV'] = vscodeDev;
			}
		}
	}

	ensureNoDisposablesAreLeakedInTestSuite();
});
