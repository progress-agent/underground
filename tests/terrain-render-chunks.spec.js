import { test, expect } from '@playwright/test';

for (const phone of [false, true]) test.describe(phone ? 'phone terrain partitions' : 'desktop terrain partitions', () => {
  test.use(phone ? { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  test('day and night pixels equal canonical terrain; scene and query objects survive submission', async ({page}) => {
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window), held = [];
      window.__terrainHold = false;
      window.requestAnimationFrame = cb => window.__terrainHold && cb.name === 'tick' ? (held.push(cb), 0) : raf(cb);
    });
    await page.goto('/?fast=1&outlines=0' + (phone ? '&touch=1' : ''));
    await page.waitForFunction(() => {
      const u = window.__ug;
      return u?.bakedStats?.tilesTotal > 0 && u.bakedStats.tilesBuilt === u.bakedStats.tilesTotal && u.groundReady && u.lateLayers.settled() && u.roads.stats.state === 'ready';
    }, null, {timeout:180000});
    await page.waitForTimeout(3000);
    for (const hour of [13, 23]) {
      await page.evaluate(hour => {
        const u=window.__ug;u.sim.paused=true;u.controls.enableDamping=false;
        window.__ugClouds.setTimeOverride(900);window.__ugSun.setHour(hour,{persist:false});
        u.setRenderQualityMode('manual');u.renderQuality.set({scale:1,samples:0});
        u.camera.position.set(-3200,7600,-760);u.controls.target.set(12800,0,-760);u.controls.update();
      },hour);
      await page.waitForTimeout(500);
      await page.evaluate(()=>window.__terrainHold=true);await page.waitForTimeout(100);
      const result=await page.evaluate(()=>{
        const u=window.__ug,s=u.scene,r=u.composer.renderer,gl=r.getContext();
        const source=s.getObjectByName('terrainMesh'),geometry=source.geometry,index=geometry.index,children=s.children,before=s.onBeforeRender,after=s.onAfterRender;
        const capture=()=>{
          const draw=()=>u.undergroundCull.render('full',()=>u.composer.render(0));u.lakeInteriorMask.render(draw);
          const px=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,px);return px;
        };
        const a=capture();s.onBeforeRender=()=>{};s.onAfterRender=()=>{};
        let b;try{b=capture();}finally{s.onBeforeRender=before;s.onAfterRender=after;}
        const c=capture();source.visible=false;let hidden;try{hidden=capture();}finally{source.visible=true;}
        let changed=0,self=0,positive=0;for(let i=0;i<a.length;i+=4){const delta=(x,y)=>Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]));if(delta(a,b)>8)changed++;if(delta(a,c)>8)self++;if(delta(a,hidden)>8)positive++;}
        let staticMaster=true;const root=u.landmarkGroup;
        for(const value of [1,3,10,1.1]){
          u.masterHeight.setValue(value);u.structureMorph.flush();s.updateMatrixWorld();
          const matrices=[];root.traverse(o=>matrices.push([o,o.matrixWorld.toArray()]));
          root.updateWorldMatrix(true,true);
          staticMaster&&=matrices.every(([o,m])=>o.matrixWorld.elements.every((v,i)=>v===m[i]));
        }
        let visits=0;const saved=[];root.traverse(o=>{const fn=o.updateMatrixWorld;saved.push([o,fn]);o.updateMatrixWorld=function(...args){visits++;return fn.apply(this,args);};});
        s.updateMatrixWorld();const cachedVisits=visits;visits=0;root.updateMatrixWorld(true);const fullVisits=visits;
        for(const [o,fn]of saved)o.updateMatrixWorld=fn;
        return {changed,self,positive,staticMaster,cachedVisits,fullVisits,pixels:a.length/4,canonical:s.children===children&&source.geometry===geometry&&source.geometry.index===index,glError:gl.getError()};
      });
      console.log('terrain/static evidence', {phone,hour,...result});
      expect(result.cachedVisits).toBeLessThan(result.fullVisits);expect(result.staticMaster).toBe(true);expect(result.canonical).toBe(true);expect(result.glError).toBe(0);expect(result.self).toBe(0);
      expect(result.changed).toBeLessThanOrEqual(result.pixels*.00002);expect(result.positive).toBeGreaterThan(0);
      // Next iteration resumes the real app in a fresh page, keeping held-tick clocks simple.
      if(hour===13){await page.reload();await page.waitForFunction(()=>window.__ug?.lateLayers.settled()&&window.__ug.roads.stats.state==='ready'&&window.__ug.bakedStats?.tilesTotal>0&&window.__ug.bakedStats.tilesBuilt===window.__ug.bakedStats.tilesTotal,null,{timeout:180000});await page.waitForTimeout(3000);}
    }
  });
});
