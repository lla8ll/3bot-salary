import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';

test('Android manifest preserves the current product version, official host and stable package', () => {
  const twa=JSON.parse(readFileSync('twa-manifest.json'));
  const pkg=JSON.parse(readFileSync('package.json'));
  assert.equal(twa.packageId,'com.threebot.salary');
  assert.equal(twa.appVersion,pkg.version);
  assert.equal(twa.appVersionCode,2);
  assert.equal(twa.host,'salary.3bot.dev');
  assert.equal(twa.fullScopeUrl,'https://salary.3bot.dev/');
  assert.equal(twa.webManifestUrl,'https://salary.3bot.dev/manifest.webmanifest');
});
test('production web build includes the Digital Asset Links certificate for the Android package', () => {
  execFileSync(process.execPath,['scripts/build.mjs']);
  const expected=JSON.parse(readFileSync('public/.well-known/assetlinks.json'));
  assert.deepEqual(JSON.parse(readFileSync('dist/.well-known/assetlinks.json')),expected);
  const entry=expected.find(x=>x.target?.package_name==='com.threebot.salary');
  assert.ok(entry.relation.includes('delegate_permission/common.handle_all_urls'));
  assert.match(entry.target.sha256_cert_fingerprints[0],/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/);
});

test('public release certificate matches Android association and is a valid self-signed RSA certificate', () => {
  const cert=new X509Certificate(readFileSync('scripts/salary-release-cert.pem'));
  const entry=JSON.parse(readFileSync('public/.well-known/assetlinks.json'))[0];
  assert.equal(cert.fingerprint256,entry.target.sha256_cert_fingerprints[0]);
  assert.equal(cert.publicKey.asymmetricKeyType,'rsa');
  assert.equal(cert.publicKey.asymmetricKeyDetails.modulusLength,3072);
  assert.ok(cert.verify(cert.publicKey));
});

test('Android workflows pin the reviewed Guava and Pillow versions after generation', () => {
  for (const file of ['.github/workflows/android-preview.yml','.github/workflows/android-twa.yml']) {
    const workflow=readFileSync(file,'utf8');
    const generator=workflow.indexOf('guarded-bubblewrap.cjs update --skipVersionUpgrade');
    const guava=workflow.indexOf('dependencies { implementation("com.google.guava:guava:33.7.2-android") }');
    const build=workflow.indexOf(':app:assembleRelease :app:bundleRelease');
    assert.match(workflow,/Pillow==13\.0\.0/);
    assert.doesNotMatch(workflow,/Pillow==11\.3\.0/);
    assert.ok(generator >= 0 && guava > generator && build > guava);
    assert.match(workflow,/grep -Fx.*33\.7\.2-android/);
  }
});

test('Android preview uses locked guarded tooling without signing or release access', () => {
  const workflow=readFileSync('.github/workflows/android-preview.yml','utf8');
  const lock=JSON.parse(readFileSync('scripts/bubblewrap-tooling/package-lock.json','utf8'));
  const pkg=JSON.parse(readFileSync('scripts/bubblewrap-tooling/package.json','utf8'));
  assert.equal(pkg.dependencies['@bubblewrap/cli'],'1.28.1');
  assert.equal(lock.packages['node_modules/@bubblewrap/cli'].version,'1.28.1');
  assert.equal(lock.packages['node_modules/@bubblewrap/core'].version,'1.28.1');
  assert.equal(lock.packages['node_modules/@bubblewrap/validator'].version,'1.28.1');
  assert.equal(lock.packages['node_modules/glob'].version,'15.0.21');
  assert.equal(lock.packages['node_modules/minimatch'].version,'11.0.33');
  assert.equal(lock.packages['node_modules/tar'].version,'8.2.4');
  assert.match(workflow,/npm ci --prefix scripts\/bubblewrap-tooling --ignore-scripts/);
  assert.match(workflow,/guarded-bubblewrap\.cjs --self-test/);
  assert.match(workflow,/guarded-bubblewrap\.cjs update --skipVersionUpgrade/);
  assert.match(workflow,/:app:assembleRelease :app:bundleRelease/);
  assert.doesNotMatch(workflow,/secrets\.|contents:\s*write|keytool -genkeypair|BUBBLEWRAP_KEY|actions\/upload-artifact@/);
});

test('Release generation has no key access and signing is manually gated in a separate runner', () => {
  const workflow=readFileSync('.github/workflows/android-twa.yml','utf8');
  const build=workflow.slice(workflow.indexOf('  build:\n'),workflow.indexOf('  sign:\n'));
  const sign=workflow.slice(workflow.indexOf('  sign:\n'),workflow.indexOf('  publish:\n'));
  const publish=workflow.slice(workflow.indexOf('  publish:\n'));
  assert.match(workflow,/^on:\n  workflow_dispatch:/m);
  assert.doesNotMatch(workflow,/^  (push|pull_request|schedule):/m);
  assert.match(build,/github\.event_name == 'workflow_dispatch'/);
  assert.match(build,/npm ci --prefix scripts\/bubblewrap-tooling --ignore-scripts/);
  assert.match(build,/guarded-bubblewrap\.cjs update --skipVersionUpgrade/);
  assert.match(build,/:app:assembleRelease :app:bundleRelease/);
  assert.doesNotMatch(build,/secrets\.|contents:\s*write|keytool -genkeypair|openssl pkcs12|jarsigner -keystore|apksigner" sign/);
  assert.match(sign,/needs: build/);
  assert.match(sign,/inputs\.publish_release && github\.ref == 'refs\/heads\/main' && github\.event_name == 'workflow_dispatch'/);
  assert.match(sign,/name: salary-android-unsigned/);
  assert.match(sign,/sha256sum --strict -c SHA256SUMS/);
  assert.match(sign,/secrets\.ANDROID_RELEASE_PRIVATE_KEY_PKCS8_BASE64/);
  assert.match(sign,/rm -rf "\$key_dir"/);
  assert.match(sign,/openssl x509 -in scripts\/salary-release-cert\.pem -pubkey -noout \| cmp/);
  assert.doesNotMatch(sign,/npm (ci|install|run)|bubblewrap (update|build)|gradle --|contents:\s*write/);
  assert.match(publish,/needs: sign/);
  assert.match(publish,/inputs\.publish_release && github\.ref == 'refs\/heads\/main' && github\.event_name == 'workflow_dispatch'/);
  assert.match(publish,/contents: write/);
  assert.match(publish,/gh release create/);
});
