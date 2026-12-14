import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const baked=new URL('../public/data/surface/baked/',import.meta.url);
test('the three hidden L3 failures retain preview bytes and their offsets refuse another reference hash',t=>{
 const preview=fs.readFileSync(new URL('outline-preview/buildings.bin',baked));
 const active=fs.readFileSync(new URL('buildings.bin',baked));
 assert.equal(createHash('sha256').update(preview).digest('hex'),'df2b31cca6786c4c217ddb81ff6e83193229b1c4aaffb67726ac3e965de18118');
 for(const offset of [6277762,7888224,10099160])assert.deepEqual(active.subarray(offset,offset+14),preview.subarray(offset,offset+14),`preview rectangle at ${offset}`);
 // Keep temporary test artefacts local to this checkout.
 const tmp=fs.mkdtempSync(fileURLToPath(new URL('../.preview-retention-test-',import.meta.url)));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const wrong=Buffer.from(preview);wrong[6277762]^=1;
 fs.writeFileSync(tmp+'/buildings.bin',wrong);
 fs.copyFileSync(new URL('buildings-square.bin',baked),tmp+'/buildings-square.bin');
 // Internally consistent metadata still cannot make offsets from another payload valid.
 const meta=JSON.parse(fs.readFileSync(new URL('outline-preview/meta.json',baked)));
 meta.payloadSha256=createHash('sha256').update(wrong).digest('hex');
 fs.writeFileSync(tmp+'/meta.json',JSON.stringify(meta));
 const run=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/buildings/trim-clearance.mjs',import.meta.url)),'--reference',tmp,'--evidence',tmp+'/evidence.json'],{encoding:'utf8'});
 assert.equal(run.status,1,run.stdout+run.stderr);
 assert.match(run.stderr,/Retained preview rectangle offsets require reference SHA-256 df2b31cca6786c4c217ddb81ff6e83193229b1c4aaffb67726ac3e965de18118/);
 assert.equal(fs.existsSync(tmp+'/evidence.json'),false);
 assert.deepEqual(fs.readFileSync(new URL('buildings.bin',baked)),active,'wrong reference must not write the overlay');
});
