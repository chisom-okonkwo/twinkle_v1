import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { microphonePermissionIssue } from '../src/lib/microphone-permission.ts';
test('recording does not send a retryable denial to Settings; blocked access provides the correct host-app guidance',()=>{
 assert.equal(microphonePermissionIssue({granted:true,canAskAgain:false}),null);
 const retry=microphonePermissionIssue({granted:false,canAskAgain:true});assert.equal(retry.needsSettings,false);assert.match(retry.message,/Start recording again/);
 const blocked=microphonePermissionIssue({granted:false,canAskAgain:false});assert.equal(blocked.needsSettings,true);assert.match(blocked.message,/updated Twinkle/);
 assert.match(microphonePermissionIssue({granted:false,canAskAgain:false},true).message,/Expo Go/);
});
test('the final merged native configuration declares RECORD_AUDIO without a removal directive and includes iOS usage text',()=>{
 const result=JSON.parse(execFileSync(process.execPath,['node_modules/expo/bin/cli','config','--type','introspect','--json'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,TWINKLE_ANDROID_PACKAGE:'com.twinkle.permissioncheck',GOOGLE_SERVICES_JSON:''}}));
 const mods=result._internal.modResults;
 const entries=mods.android.manifest.manifest['uses-permission'].filter(p=>p.$['android:name']==='android.permission.RECORD_AUDIO');
 assert.equal(entries.length,1);assert.notEqual(entries[0].$['tools:node'],'remove');
 assert.match(mods.ios.infoPlist.NSMicrophoneUsageDescription,/record/i);
});
