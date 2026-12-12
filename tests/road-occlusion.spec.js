import {test,expect} from '@playwright/test';
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1});

test('a road hides the exposed Bank wall from the production pointer, and Roads off reveals it',async({page})=>{
  test.setTimeout(240000);
  await page.goto('/?fast=1&buildings=baked&mh=1.1&outlines=0');
  await page.waitForFunction(()=>{const u=window.__ug;return u?.bakedStats?.tilesTotal>0&&u.bakedStats.tilesBuilt===u.bakedStats.tilesTotal&&u.groundReady&&u.lateLayers.settled()&&u.roads.stats.state==='ready';},null,{timeout:180000});
  await page.evaluate(()=>{const u=__ug;u.modes.activate('deity');u.controls.enableDamping=false;u.camera.position.set(2952.9,337.8,-732.9);u.controls.target.set(1910.1,196.2,-783.7);u.controls.update();u.sim.paused=true;__ugSun.setHour(13,{persist:false});__ugClouds.setTimeOverride(900);});
  await page.waitForTimeout(1500);await page.waitForFunction(()=>__ug.roads.stats.pending===0);
  const pick=()=>page.evaluate(()=>{const u=__ug,T=__ugTHREE,p=u.lensSystem.distortNdc(653/1440*2-1,-(711/900*2-1)),r=new T.Raycaster();r.setFromCamera(new T.Vector2(p.x,p.y),u.camera);const o=r.ray.origin,d=r.ray.direction;return u.stationBuildings.meshes.pickRay(o.x,o.y,o.z,d.x,d.y,d.z)?.building?.key||null;});
  expect(await pick()).toBeNull();
  await page.mouse.move(653,711);await page.waitForTimeout(300);
  expect(await page.locator('#hoverTip').textContent()).not.toContain('Bank');
  // Exercise the merged Plain fast-material path at the same production ray.
  await page.evaluate(()=>__ug.roads.groundCue.setStrength(0));
  await page.waitForFunction(()=>__ug.roads.group.children.some(m=>m.visible&&m.material.name==='road-surface-plain-fast'));
  expect(await pick()).toBeNull();
  await page.evaluate(()=>__ug.roads.setEnabled(false));await page.waitForTimeout(300);
  expect(await pick()).toBe('p-bank');
});
