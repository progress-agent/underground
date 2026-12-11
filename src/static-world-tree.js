// For an authored static subtree whose owner explicitly invalidates structural
// changes. Parent transforms, reparenting and added/removed children still force
// a complete native update. Picking's updateWorldMatrix remains native.
export function cacheStaticWorldTree(root) {
  const update=root.updateMatrixWorld,auto=root.matrixAutoUpdate;
  const methods={add:root.add,remove:root.remove,clear:root.clear};
  let dirty=true;
  root.updateMatrix();root.matrixAutoUpdate=false;
  const invalidate=()=>{dirty=true;root.updateMatrix();};
  root.updateMatrixWorld=function(force){
    if(force||dirty||this.matrixWorldNeedsUpdate){dirty=false;return update.call(this,true);}
  };
  for(const [name,method]of Object.entries(methods))root[name]=function(...args){invalidate();return method.apply(this,args);};
  return {invalidate,dispose(){root.updateMatrixWorld=update;root.matrixAutoUpdate=auto;Object.assign(root,methods);root.matrixWorldNeedsUpdate=true;}};
}
