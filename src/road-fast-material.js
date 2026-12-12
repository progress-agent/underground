// A precompiled path for Plain roads with no ground cue and no tile mask.
// These are uniform branches in the full shader. Making their false values
// static lets the driver remove their varyings/registers as well as the work.
export function specializePlainRoad(material) {
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('if(uRoadFar>.5)', 'if(false)')
      .replace('if(uRoadLook>2.5)', 'if(false)')
      .replace('if (uGroundCue > 0.0)', 'if (false)');
  };
  const programKey = key.call(material) + '|plain-unmasked-cue-off';
  material.customProgramCacheKey = () => programKey;
  material.name = 'road-surface-plain-fast';
  return material;
}
