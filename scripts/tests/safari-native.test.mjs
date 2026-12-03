import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const version=JSON.parse(read('package.json')).version;
test('simulator dry run is offline and unsigned with package version',()=>{
 const out=execFileSync('bash',['scripts/safari-build.sh','simulator','Debug','--no-sign','--dry-run'],{encoding:'utf8'});
 assert.match(out,/generic\/platform=iOS Simulator/);
 assert.match(out,/CODE_SIGNING_ALLOWED=NO/);
 assert.ok(out.split(/\s+/).includes(`MARKETING_VERSION=${version}`));
 assert.doesNotMatch(out,/CURRENT_PROJECT_VERSION=/);
 assert.doesNotMatch(out,/-allowProvisioningUpdates/);
});
test('reject invalid platform before any build',()=>{
 assert.throws(()=>execFileSync('bash',['scripts/safari-build.sh','invalid','Debug','--dry-run'],{stdio:'pipe'}));
});
test('native page responds to platform and settings errors',()=>{
 const elements=Object.fromEntries(['settings','status','instructions','ai','report'].map(id=>[id,{textContent:'',hidden:false,addEventListener(){}}]));
 const context=vm.createContext({
  window:{}, URL, document:{getElementById:id=>elements[id],documentElement:{},querySelectorAll:()=>[]},
  webkit:{messageHandlers:{controller:{postMessage(){}}}},
 });
 vm.runInContext(read('safari/Shared (App)/Resources/Strings.js'),context);
 vm.runInContext(read('safari/Shared (App)/Resources/Script.js'),context);
 context.setLanguages(['en'],'ios');
 context.show('ios',null,false); assert.equal(elements.settings.hidden,true); assert.match(elements.instructions.textContent,/Settings > Apps > Safari/);
 context.show('ios',null,true); assert.equal(elements.settings.hidden,false);
 context.show('mac',true,true); assert.match(elements.status.textContent,/on/);
 context.settingsError(); assert.match(elements.status.textContent,/manually/);
});
test('native project keeps four target versions and iOS minimums aligned',()=>{
 const project=read('safari/Uzero.xcodeproj/project.xcproj');
 const versions=Array.from(project.matchAll(/"MARKETING_VERSION": "([^"]+)"/g),match=>match[1]);
 const builds=Array.from(project.matchAll(/"CURRENT_PROJECT_VERSION": "([^"]+)"/g),match=>match[1]);
 assert.deepEqual(versions,Array(4).fill(version));
 assert.equal(builds.length,4);
 assert.equal(new Set(builds).size,1);
 assert.match(builds[0],/^[1-9]\d*$/);
 assert.equal((project.match(/"IPHONEOS_DEPLOYMENT_TARGET": "17.0"/g)||[]).length,2);
});
test('page permits zoom and uses a fluid scrollable container',()=>{
 assert.doesNotMatch(read('safari/Shared (App)/Resources/Base.lproj/Main.html'),/user-scalable=no/);
 assert.doesNotMatch(read('safari/Shared (App)/Resources/Style.css'),/min-width:\s*360px/);
 assert.match(read('safari/Shared (App)/ViewController.swift'),/isScrollEnabled = true/);
});
test('Mac setup opens tall enough for the settings action and can resize',()=>{
 const storyboard=read('safari/macOS (App)/Base.lproj/Main.storyboard');
 assert.match(storyboard,/<windowStyleMask [^>]*resizable="YES"/);
 const height=storyboard.match(/<rect key="contentRect" [^>]*height="(\d+)"/);
 assert.ok(height && Number(height[1]) >= 750);
});
