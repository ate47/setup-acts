import * as core from '@actions/core';
import * as tc from '@actions/tool-cache';
import * as fs from 'fs';
import * as path from 'path';
import * as exec from '@actions/exec';

interface AtianCodToolsConfig {
    cli: {
        showTitle: boolean;
    };
    updater: {
        disabled: boolean;
    };
}

function releaseUrl(version: string, asset: string): string {
    // for the latest version, we need to specify it reverse
    const urlPath =
        version === 'latest' ? 'latest/download' : `download/${version}`;

    return `https://github.com/ate47/atian-cod-tools/releases/${urlPath}/${asset}`;
}

async function download(url: string): Promise<string> {
    core.info(`Downloading ${url}`);
    return tc.downloadTool(url);
}

async function downloadActs(version: string): Promise<string> {
    const isLinux = process.platform === 'linux';
    const asset = isLinux ? 'acts-linux.zip' : 'acts.zip';

    try {
        return await download(releaseUrl(version, asset));
    } catch (error) {
        const notFound =
            error instanceof tc.HTTPError && error.httpStatusCode === 404;
        if (!isLinux || version !== 'latest' || !notFound) {
            throw error;
        }
        // the latest release doesn't have a Linux build yet
        core.warning(
            `No ${asset} in the latest release, using latest_build instead`
        );
        return download(releaseUrl('latest_build', asset));
    }
}

async function run() {
    try {
        if (process.platform !== 'win32' && process.platform !== 'linux') {
            throw new Error(
                `Unsupported platform: ${process.platform}, only Windows and Linux are supported`
            );
        }

        const version = core.getInput('version', {required: true});
        const downloadHashes =
            core.getBooleanInput('hashindex', {
                required: false
            }) || false;

        const zipPath = await downloadActs(version);
        const extracted = await tc.extractZip(zipPath);

        const installDir = path.join(process.env['HOME'] || '', '.local');
        fs.mkdirSync(installDir, {recursive: true});

        core.info(`Installing to ${installDir}`);
        fs.cpSync(extracted, installDir, {recursive: true});

        const actsPathDir = path.join(installDir, 'acts', 'bin');

        core.addPath(actsPathDir);
        core.setOutput('acts-path', actsPathDir);

        core.info(`AtianCodTools version ${version} installed successfully`);

        // we write the default config to disable the updater (it would be dumb to run it twice)
        const actsConfig: AtianCodToolsConfig = {
            cli: {
                showTitle: true
            },
            updater: {
                disabled: true
            }
        };

        fs.writeFileSync(
            path.join(actsPathDir, 'acts.json'),
            JSON.stringify(actsConfig, null, 4)
        );

        if (downloadHashes) {
            const actsExe = process.platform === 'linux' ? 'acts' : 'acts.exe';
            await exec.exec(path.join(actsPathDir, actsExe), [
                'download_hash_index'
            ]);
            core.info('Hash index downloaded successfully');
        }
    } catch (error: any) {
        core.setFailed(error.message);
    }
}

void run();
