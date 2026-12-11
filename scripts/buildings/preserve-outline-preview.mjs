// The outline experiments are still Jordan's preview choices. Their coordinate
// matcher must receive the same rectangles it received in that preview, even
// while the default path gains road-clearance refits. No set is rebuilt.
import fs from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {assertBakeOutput,writeLocal} from '../surface-overlay.mjs';
export async function preserveOutlinePreview(reference,out,guard){
 const target=path.join(out,'outline-preview');
 await assertBakeOutput(target,['buildings.bin','buildings.z.bin','meta.json'],guard);
 await fs.mkdir(target,{recursive:true});
 const bytes=await fs.readFile(path.join(reference,'buildings.bin'));
 await writeLocal(path.join(target,'buildings.bin'),bytes,guard);
 await writeLocal(path.join(target,'buildings.z.bin'),gzipSync(bytes,{level:6}),guard);
 await writeLocal(path.join(target,'meta.json'),await fs.readFile(path.join(reference,'meta.json')),guard);
}
